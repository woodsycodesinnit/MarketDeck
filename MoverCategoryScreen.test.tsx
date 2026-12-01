import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MoverCategoryScreen from './MoverCategoryScreen';
import {
  DEFAULT_MARKET_SCOPE,
  fetchMoversForCategory,
  type MarketMover,
} from './marketData';

const mockPush = jest.fn();
const mockBack = jest.fn();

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

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: (...args: unknown[]) => mockPush(...args),
    back: () => mockBack(),
  }),
  useFocusEffect: () => undefined,
}));

jest.mock('./marketData', () => {
  const actual = jest.requireActual('./marketData');
  return { ...actual, fetchMoversForCategory: jest.fn() };
});

const pennyMover: MarketMover = {
  symbol: 'NASDAQ:ABTC',
  name: 'American Bitcoin Corp.',
  exchange: 'NASDAQ',
  type: 'stock',
  price: 4.5,
  changePercent: 12.3,
  dailyVolume: 6_800_000,
  marketCap: 50_000_000,
  country: 'United States',
  industry: 'Bitcoin Mining',
};

describe('MoverCategoryScreen', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockPush.mockClear();
    mockBack.mockClear();
    jest.mocked(fetchMoversForCategory).mockResolvedValue({
      gainers: [pennyMover],
      losers: [],
    });
  });

  it('lets users adjust filters and add a mover to favourites', async () => {
    const screen = await render(
      <MoverCategoryScreen
        category="pennyStocks"
        scope={DEFAULT_MARKET_SCOPE}
      />,
    );
    await waitFor(() => expect(screen.getByLabelText('NASDAQ:ABTC, 12.30 percent')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Open filters'));
    await screen.findByLabelText('Minimum volume 5M shares');
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Minimum volume 5M shares'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Minimum move 5%'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Maximum share price'), '2');
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Maximum market cap in millions'), '500');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Apply filters'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Open filters'));
    });
    expect(screen.getByLabelText('Minimum volume 5M shares').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Minimum move 5%').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Maximum share price').props.value).toBe('2');
    expect(screen.getByLabelText('Maximum market cap in millions').props.value).toBe('500');
    expect(screen.queryByText(
      'Use non-negative numbers and make sure each minimum is no greater than its maximum.',
    )).toBeNull();

    await waitFor(() => {
      expect(fetchMoversForCategory).toHaveBeenLastCalledWith(
        expect.objectContaining({
          minDailyVolume: 5_000_000,
          minChangePercent: 5,
          maxPrice: 2,
          maxMarketCap: 500_000_000,
        }),
        DEFAULT_MARKET_SCOPE,
        expect.any(AbortSignal),
        50,
      );
    });

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Add NASDAQ:ABTC to favourites'));
    });
    await waitFor(() => {
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        'marketdeck:favorites',
        JSON.stringify(['NASDAQ:ABTC']),
      );
      expect(screen.getByLabelText('Remove NASDAQ:ABTC from favourites')).toBeTruthy();
    });
  });

  it('opens a selected mover in its chart route', async () => {
    const screen = await render(
      <MoverCategoryScreen
        category="pennyStocks"
        scope={DEFAULT_MARKET_SCOPE}
      />,
    );
    await waitFor(() => expect(screen.getByLabelText('NASDAQ:ABTC, 12.30 percent')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('NASDAQ:ABTC, 12.30 percent'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/chart',
      params: {
        symbol: 'NASDAQ:ABTC',
        name: 'American Bitcoin Corp.',
        exchange: 'NASDAQ',
        type: 'stock',
      },
    });
  });

  it('allows selecting more than one industry filter', async () => {
    const softwareMover = { ...pennyMover, symbol: 'NASDAQ:SOFT', industry: 'Software' };
    jest.mocked(fetchMoversForCategory).mockResolvedValueOnce({
      gainers: [pennyMover, softwareMover],
      losers: [],
    });

    const screen = await render(
      <MoverCategoryScreen category="pennyStocks" scope={DEFAULT_MARKET_SCOPE} />,
    );
    await waitFor(() => expect(screen.getByLabelText('NASDAQ:ABTC, 12.30 percent')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('Open filters'));
    await screen.findByLabelText('Industry Bitcoin Mining');

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Industry Bitcoin Mining'));
      fireEvent.press(screen.getByLabelText('Industry Software'));
    });
    expect(screen.getByLabelText('Industry Bitcoin Mining').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Industry Software').props.accessibilityState.selected).toBe(true);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Apply filters'));
    });
    await waitFor(() => {
      expect(fetchMoversForCategory).toHaveBeenLastCalledWith(
        expect.objectContaining({ industries: ['Bitcoin Mining', 'Software'] }),
        DEFAULT_MARKET_SCOPE,
        expect.any(AbortSignal),
        50,
      );
    });
  });

  it('migrates previously saved single-industry filters', async () => {
    jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify({
      minDailyVolume: 1_000_000,
      minChangePercent: 0,
      industry: 'Bitcoin Mining',
    }));

    const screen = await render(
      <MoverCategoryScreen category="pennyStocks" scope={DEFAULT_MARKET_SCOPE} />,
    );
    await waitFor(() => {
      expect(fetchMoversForCategory).toHaveBeenLastCalledWith(
        expect.objectContaining({ industries: ['Bitcoin Mining'] }),
        DEFAULT_MARKET_SCOPE,
        expect.any(AbortSignal),
        50,
      );
    });

    fireEvent.press(screen.getByLabelText('Open filters'));
    await screen.findByLabelText('Industry Bitcoin Mining');
    expect(screen.getByLabelText('Industry Bitcoin Mining').props.accessibilityState.selected).toBe(true);
  });

  it('keeps Asian cards out of chart navigation', async () => {
    const asianMover: MarketMover = {
      ...pennyMover,
      symbol: 'KRX:005930',
      name: 'Samsung Electronics',
      price: 10_000,
      marketCap: 20_000_000_000_000,
      country: 'South Korea',
    };
    jest.mocked(fetchMoversForCategory).mockResolvedValueOnce({
      gainers: [asianMover],
      losers: [],
    });

    const screen = await render(
      <MoverCategoryScreen
        category="largeCap"
        scope={{ region: 'asia', excludeUSA: false }}
      />,
    );
    await waitFor(() => expect(screen.getByText('10,000.00 · Vol 6.8M')).toBeTruthy());

    expect(screen.queryByLabelText('KRX:005930, 12.30 percent')).toBeNull();
    expect(screen.getByLabelText('Add KRX:005930 to favourites')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    expect(fetchMoversForCategory).toHaveBeenLastCalledWith(
      expect.any(Object),
      { region: 'asia', excludeUSA: false },
      expect.any(AbortSignal),
      50,
    );
  });
});
