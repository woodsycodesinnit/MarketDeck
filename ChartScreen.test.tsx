import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import ChartScreen from './ChartScreen';
import { fetchMarketPrice } from './marketData';

const mockBack = jest.fn();
const mockUseLocalSearchParams = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () =>
  ({
    __esModule: true,
    default: {
      getItem: jest.fn().mockResolvedValue(null),
      setItem: jest.fn().mockResolvedValue(undefined),
      removeItem: jest.fn().mockResolvedValue(undefined),
      clear: jest.fn().mockResolvedValue(undefined),
    },
  }),
);

jest.mock('react-native-webview', () => ({
  WebView: () => null,
}));

jest.mock('expo-linking', () => ({
  openURL: jest.fn().mockResolvedValue(true),
}));

jest.mock('./marketData', () => ({
  fetchMarketPrice: jest.fn(),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: (...args: unknown[]) => mockBack(...args) }),
  useLocalSearchParams: () => mockUseLocalSearchParams(),
}));

describe('ChartScreen', () => {
  beforeEach(async () => {
    mockBack.mockClear();
    mockUseLocalSearchParams.mockReturnValue({
      symbol: 'NASDAQ:AAPL',
      name: 'Apple Inc.',
      exchange: 'NASDAQ',
      type: 'stock',
    });
    jest.clearAllMocks();
    await AsyncStorage.clear();
    jest.mocked(fetchMarketPrice).mockResolvedValue(46303);
  });

  it('shows the latest price above the chart', async () => {
    const screen = await render(<ChartScreen />);

    await waitFor(() => expect(screen.getByText('46,303')).toBeTruthy());
    expect(fetchMarketPrice).toHaveBeenCalledWith('NASDAQ:AAPL', expect.any(AbortSignal));
  });

  it('updates the chart candle interval', async () => {
    const screen = await render(<ChartScreen />);

    expect(screen.getByText('Apple Inc.')).toBeTruthy();
    expect(screen.getByLabelText('1D candles').props.accessibilityState.selected).toBe(true);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('5m candles'));
    });

    expect(screen.getByLabelText('5m candles').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('1D candles').props.accessibilityState.selected).toBe(false);
  });

  it('returns to the dashboard and saves favourites', async () => {
    const screen = await render(<ChartScreen />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Add to favourites'));
    });
    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        'marketdeck:favorites',
        JSON.stringify(['NASDAQ:AAPL']),
      );
    });
    expect(screen.getByLabelText('Remove from favourites')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Back to dashboard'));
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it.each(['KRX:005930', 'TSE:9432'])(
    'opens %s charts on TradingView when embeds are unsupported',
    async (symbol) => {
      mockUseLocalSearchParams.mockReturnValue({
        symbol,
        name: 'Test company',
        exchange: symbol.split(':')[0],
        type: 'stock',
      });
      const screen = await render(<ChartScreen />);

      expect(screen.getByText('Embedded charts are not available for this exchange.')).toBeTruthy();
      expect(screen.queryByLabelText('1D candles')).toBeNull();

      await act(async () => {
        fireEvent.press(screen.getByLabelText('Open chart in TradingView'));
      });

      expect(Linking.openURL).toHaveBeenCalledWith(
        `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`,
      );
    },
  );

  it('shows an error if TradingView cannot be opened', async () => {
    mockUseLocalSearchParams.mockReturnValue({
      symbol: 'KRX:005930',
      name: 'Samsung Electronics',
      exchange: 'KRX',
      type: 'stock',
    });
    jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('Unavailable'));
    const screen = await render(<ChartScreen />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Open chart in TradingView'));
    });

    expect(screen.getByText('Could not open TradingView. Please try again.')).toBeTruthy();
  });
});
