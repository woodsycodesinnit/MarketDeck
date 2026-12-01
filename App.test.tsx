import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import App from './App';
import { DEFAULT_MARKET_SCOPE, fetchBigMovers, searchTickers } from './marketData';

const mockPush = jest.fn();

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

jest.mock('react-native-webview', () => {
  return { WebView: () => null };
});

jest.mock('./marketData', () => {
  const actual = jest.requireActual('./marketData');
  return {
    ...actual,
    fetchBigMovers: jest.fn(),
    searchTickers: jest.fn(),
  };
});

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: (...args: unknown[]) => mockPush(...args) }),
  useFocusEffect: () => undefined,
}));

const gainers = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA',
    exchange: 'NASDAQ',
    type: 'stock',
    price: 140,
    changePercent: 5.2,
    dailyVolume: 20_000_000,
    marketCap: 3_000_000_000_000,
    country: 'United States',
    industry: 'Semiconductors',
  },
];

describe('MarketDeck', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
    mockPush.mockClear();
    jest.mocked(fetchBigMovers).mockResolvedValue({
      largeCap: {
        gainers,
        losers: [{
          ...gainers[0],
          symbol: 'TSLA',
          name: 'Tesla',
          price: 300,
          changePercent: -3.1,
        }],
      },
      interesting: {
        gainers: [{
          ...gainers[0],
          symbol: 'NASDAQ:ABTC',
          name: 'American Bitcoin Corp.',
          marketCap: 2_000_000_000,
        }],
        losers: [],
      },
      pennyStocks: {
        gainers: [],
        losers: [],
      },
    });
    jest.mocked(searchTickers).mockResolvedValue([
      { symbol: 'NASDAQ:TSLA', name: 'Tesla', exchange: 'NASDAQ', type: 'stock' },
    ]);
  });

  it('shows live mover categories and their top symbols', async () => {
    const screen = await render(<App />);

    expect(screen.getByText('Dashboard')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('Big movers')).toBeTruthy();
      expect(screen.getByText('Large-cap movers')).toBeTruthy();
      expect(screen.getByText('Interesting companies')).toBeTruthy();
      expect(screen.getByText('Penny stock movers')).toBeTruthy();
      expect(screen.getByText('▲ Gainer: NVDA +5.20%')).toBeTruthy();
      expect(screen.getByText('▼ Loser: TSLA -3.10%')).toBeTruthy();
    });
  });

  it('opens a category in its own filterable view', async () => {
    const screen = await render(<App />);
    await waitFor(() => expect(screen.getByText('Large-cap movers')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('View Interesting companies'));
    });

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/movers',
      params: {
        category: 'interesting',
        region: 'international',
        excludeUSA: 'false',
      },
    });
  });

  it('reloads movers when a market flag is selected', async () => {
    const screen = await render(<App />);
    await waitFor(() => expect(screen.getByLabelText('EU market')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('EU market'));
    });

    await waitFor(() => {
      expect(fetchBigMovers).toHaveBeenLastCalledWith(
        expect.any(AbortSignal),
        { region: 'eu', excludeUSA: false },
      );
    });
    expect(screen.queryByLabelText('Exclude USA from international markets')).toBeNull();
  });

  it('uses the Exclude USA switch to update international scan scope', async () => {
    const screen = await render(<App />);
    const excludeUSASwitch = screen.getByRole('switch', {
      name: 'Exclude USA from international markets',
    });

    expect(excludeUSASwitch.props.value).toBe(false);
    await act(async () => {
      fireEvent(excludeUSASwitch, 'valueChange', true);
    });

    await waitFor(() => {
      expect(fetchBigMovers).toHaveBeenLastCalledWith(
        expect.any(AbortSignal),
        { region: 'international', excludeUSA: true },
      );
    });
    expect(screen.getByRole('switch', {
      name: 'Exclude USA from international markets',
    }).props.value).toBe(true);
  });

  it('opens the Discuss community preview', async () => {
    const screen = await render(<App />);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Open Discuss'));
    });
    expect(mockPush).toHaveBeenCalledWith('/discuss');
  });

  it('uses the combined Asian market scope', async () => {
    const screen = await render(<App />);
    await waitFor(() => expect(screen.getByLabelText('Asian Markets market')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Asian Markets market'));
    });
    await waitFor(() => {
      expect(fetchBigMovers).toHaveBeenLastCalledWith(
        expect.any(AbortSignal),
        { region: 'asia', excludeUSA: false },
      );
    });

    await act(async () => {
      fireEvent.press(screen.getByLabelText('View Large-cap movers'));
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/movers',
      params: {
        category: 'largeCap',
        region: 'asia',
        excludeUSA: 'false',
      },
    });
  });

  it('closes ticker search when the user taps outside the search panel', async () => {
    const screen = await render(<App />);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Search tickers'));
    });
    expect(screen.getByPlaceholderText('Search ticker or company...')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Close ticker search'));
    });

    expect(screen.queryByPlaceholderText('Search ticker or company...')).toBeNull();
  });

  it('searches TradingView tickers as the query is typed', async () => {
    const screen = await render(<App />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Search tickers'));
    });
    fireEvent.changeText(
      screen.getByPlaceholderText('Search ticker or company...'),
      'Tesla',
    );

    await waitFor(() => {
      expect(searchTickers).toHaveBeenCalledWith(
        'Tesla',
        expect.any(AbortSignal),
        DEFAULT_MARKET_SCOPE,
      );
      expect(screen.getByText('Tesla')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByText('Tesla'));
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/chart',
      params: { symbol: 'NASDAQ:TSLA', name: 'Tesla', exchange: 'NASDAQ', type: 'stock' },
    });
  });
});
