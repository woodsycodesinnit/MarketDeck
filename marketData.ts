export type Market = {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
};

export type MarketMover = Market & {
  price: number;
  changePercent: number;
  dailyVolume: number;
  marketCap: number | null;
  country: string | null;
  industry: string | null;
};

export type MoverLists = {
  gainers: MarketMover[];
  losers: MarketMover[];
};

export type MoverCategory = 'largeCap' | 'interesting' | 'pennyStocks';

export type MarketRegion =
  | 'international'
  | 'uk'
  | 'eu'
  | 'usa'
  | 'asia';

export type MarketScope = {
  region: MarketRegion;
  excludeUSA: boolean;
};

export type MoverFilters = {
  minDailyVolume: number;
  minChangePercent: number;
  minPrice?: number;
  maxPrice?: number;
  minMarketCap?: number;
  maxMarketCap?: number;
  industries?: string[];
};

export type BigMovers = Record<MoverCategory, MoverLists>;

const SCANNER_URL = 'https://scanner.tradingview.com/global/scan';
const SEARCH_COLUMNS = ['name', 'description', 'type', 'exchange'];
const MOVER_COLUMNS = [
  ...SEARCH_COLUMNS,
  'country',
  'close',
  'change',
  'volume',
  'market_cap_basic',
  'industry',
];

const EU_COUNTRIES = [
  'Austria',
  'Belgium',
  'Bulgaria',
  'Croatia',
  'Cyprus',
  'Czech Republic',
  'Denmark',
  'Estonia',
  'Finland',
  'France',
  'Germany',
  'Greece',
  'Hungary',
  'Ireland',
  'Italy',
  'Latvia',
  'Lithuania',
  'Luxembourg',
  'Malta',
  'Netherlands',
  'Poland',
  'Portugal',
  'Romania',
  'Slovakia',
  'Slovenia',
  'Spain',
  'Sweden',
];

type ScanFilter = {
  left: string;
  operation: string;
  right: string | number | string[];
};

export const DEFAULT_MARKET_SCOPE: MarketScope = {
  region: 'international',
  excludeUSA: false,
};

export const DEFAULT_MOVER_FILTERS: Record<MoverCategory, MoverFilters> = {
  largeCap: {
    minDailyVolume: 1_000_000,
    minChangePercent: 0,
    minPrice: 5,
    minMarketCap: 10_000_000_000,
  },
  interesting: {
    minDailyVolume: 1_000_000,
    minChangePercent: 0,
    minPrice: 5,
    minMarketCap: 100_000_000,
    maxMarketCap: 10_000_000_000,
  },
  pennyStocks: {
    minDailyVolume: 1_000_000,
    minChangePercent: 0,
    maxPrice: 5,
  },
};

export function isMoverCategory(value: string): value is MoverCategory {
  return value === 'largeCap' || value === 'interesting' || value === 'pennyStocks';
}

export function isMarketRegion(value: string): value is MarketRegion {
  return [
    'international',
    'uk',
    'eu',
    'usa',
    'asia',
  ].includes(value);
}

function marketScopeFilters(scope: MarketScope): ScanFilter[] {
  if (scope.region === 'international') {
    return scope.excludeUSA
      ? [{ left: 'country', operation: 'not_in_range', right: ['United States'] }]
      : [];
  }
  if (scope.region === 'usa') {
    return [{ left: 'country', operation: 'equal', right: 'United States' }];
  }
  if (scope.region === 'uk') {
    return [{ left: 'country', operation: 'equal', right: 'United Kingdom' }];
  }
  if (scope.region === 'eu') {
    return [{ left: 'country', operation: 'in_range', right: EU_COUNTRIES }];
  }
  return [{
    left: 'country',
    operation: 'in_range',
    right: ['South Korea', 'Japan'],
  }];
}

type ScanRow = {
  s?: unknown;
  d?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function marketFromScanRow(row: unknown): Market | undefined {
  if (!isRecord(row) || typeof row.s !== 'string' || !Array.isArray(row.d)) return undefined;
  const [ticker, description, type, exchange] = row.d;
  if (typeof ticker !== 'string' || typeof description !== 'string') return undefined;

  return {
    symbol: row.s,
    name: description,
    exchange: typeof exchange === 'string' ? exchange : 'TradingView',
    type: typeof type === 'string' ? type : 'Ticker',
  };
}

async function scan(
  filter: { left: string; operation: string; right: string | number | string[] }[],
  columns: string[],
  range: [number, number],
  sort?: { sortBy: string; sortOrder: 'asc' | 'desc' },
  signal?: AbortSignal,
) {
  const response = await fetch(SCANNER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({
      filter,
      options: { lang: 'en' },
      columns,
      range,
      sort,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Market data request failed (${response.status}).`);
  }

  const result: unknown = await response.json();
  if (!isRecord(result) || !Array.isArray(result.data)) {
    throw new Error('Market data returned an unexpected response.');
  }
  return result.data as ScanRow[];
}

export async function fetchMarketPrice(symbol: string, signal?: AbortSignal): Promise<number> {
  const ticker = symbol.split(':').pop() ?? '';
  if (!ticker) throw new Error('Ticker symbol is empty.');

  const rows = await scan(
    [{ left: 'name', operation: 'equal', right: ticker }],
    ['name', 'close'],
    [0, 50],
    undefined,
    signal,
  );
  const row = rows.find((candidate) =>
    (candidate.s === symbol ||
      (!symbol.includes(':') &&
        typeof candidate.s === 'string' &&
        candidate.s.endsWith(`:${ticker}`))) &&
    Array.isArray(candidate.d),
  );
  const price = Array.isArray(row?.d) ? row.d[1] : undefined;
  if (typeof price !== 'number' || !Number.isFinite(price)) {
    throw new Error(`No price data found for ${symbol}.`);
  }
  return price;
}

async function searchByField(
  query: string,
  field: 'name' | 'description',
  scope: MarketScope,
  signal?: AbortSignal,
): Promise<Market[]> {
  const rows = await scan(
    [
      { left: field, operation: 'match', right: query },
      ...marketScopeFilters(scope),
    ],
    SEARCH_COLUMNS,
    [0, 8],
    undefined,
    signal,
  );
  return rows
    .map(marketFromScanRow)
    .filter((market): market is Market =>
      market !== undefined && (market.type === 'stock' || market.type === 'fund'),
    );
}

export async function searchTickers(
  query: string,
  signal?: AbortSignal,
  scope: MarketScope = DEFAULT_MARKET_SCOPE,
): Promise<Market[]> {
  const [symbolMatches, nameMatches] = await Promise.all([
    searchByField(query, 'name', scope, signal),
    searchByField(query, 'description', scope, signal),
  ]);
  const uniqueMarkets = new Map<string, Market>();
  for (const market of [...symbolMatches, ...nameMatches]) {
    uniqueMarkets.set(market.symbol, market);
  }
  const normalizedQuery = query.toLowerCase();
  return [...uniqueMarkets.values()]
    .sort((left, right) => {
      function relevance(market: Market) {
        const ticker = market.symbol.split(':').pop()?.toLowerCase() ?? '';
        const name = market.name.toLowerCase();
        if (ticker === normalizedQuery || name === normalizedQuery) return 0;
        if (ticker.startsWith(normalizedQuery)) return 1;
        if (name.startsWith(normalizedQuery)) return 2;
        if (ticker.includes(normalizedQuery)) return 3;
        return 4;
      }
      return relevance(left) - relevance(right);
    })
    .slice(0, 8);
}

async function fetchMoverList(
  direction: 'gainers' | 'losers',
  criteria: MoverFilters,
  scope: MarketScope,
  signal?: AbortSignal,
  limit = 20,
): Promise<MarketMover[]> {
  const filters = [
    { left: 'type', operation: 'equal', right: 'stock' },
    { left: 'volume', operation: 'greater', right: criteria.minDailyVolume },
    ...marketScopeFilters(scope),
  ];

  if (criteria.industries?.length) {
    filters.push({ left: 'industry', operation: 'in_range', right: criteria.industries });
  }
  if (criteria.minPrice !== undefined) {
    filters.push({ left: 'close', operation: 'egreater', right: criteria.minPrice });
  }
  if (criteria.maxPrice !== undefined) {
    filters.push({ left: 'close', operation: 'less', right: criteria.maxPrice });
  }
  if (criteria.minMarketCap !== undefined) {
    filters.push({
      left: 'market_cap_basic',
      operation: 'egreater',
      right: criteria.minMarketCap,
    });
  }
  if (criteria.maxMarketCap !== undefined) {
    filters.push({ left: 'market_cap_basic', operation: 'less', right: criteria.maxMarketCap });
  }
  filters.push({
    left: 'change',
    operation: direction === 'gainers'
      ? criteria.minChangePercent > 0 ? 'egreater' : 'greater'
      : criteria.minChangePercent > 0 ? 'eless' : 'less',
    right: direction === 'gainers' ? criteria.minChangePercent : -criteria.minChangePercent,
  });

  const rows = await scan(
    filters,
    MOVER_COLUMNS,
    [0, limit],
    { sortBy: 'change', sortOrder: direction === 'gainers' ? 'desc' : 'asc' },
    signal,
  );

  return rows.flatMap((row) => {
    const market = marketFromScanRow(row);
    if (!market || !Array.isArray(row.d)) return [];
    const country = row.d[4];
    const price = row.d[5];
    const changePercent = row.d[6];
    const dailyVolume = row.d[7];
    const marketCap = row.d[8];
    const industry = row.d[9];
    if (
      typeof price !== 'number' ||
      !Number.isFinite(price) ||
      typeof changePercent !== 'number' ||
      !Number.isFinite(changePercent) ||
      typeof dailyVolume !== 'number' ||
      !Number.isFinite(dailyVolume)
    ) {
      return [];
    }
    if (typeof marketCap !== 'number' && marketCap !== null) return [];
    if (typeof marketCap === 'number' && !Number.isFinite(marketCap)) return [];
    if (typeof country !== 'string' && country !== null) return [];
    if (typeof industry !== 'string' && industry !== null) return [];

    return [{
      ...market,
      price,
      changePercent,
      dailyVolume,
      marketCap,
      country,
      industry,
    }];
  }).slice(0, limit);
}

async function fetchMoverCategory(
  filters: MoverFilters,
  scope: MarketScope,
  signal?: AbortSignal,
  limit = 20,
): Promise<MoverLists> {
  const [gainers, losers] = await Promise.all([
    fetchMoverList('gainers', filters, scope, signal, limit),
    fetchMoverList('losers', filters, scope, signal, limit),
  ]);
  return { gainers, losers };
}

export async function fetchMoversForCategory(
  filters: MoverFilters,
  scope: MarketScope,
  signal?: AbortSignal,
  limit = 20,
): Promise<MoverLists> {
  return fetchMoverCategory(filters, scope, signal, limit);
}

export async function fetchBigMovers(
  signal?: AbortSignal,
  scope: MarketScope = DEFAULT_MARKET_SCOPE,
): Promise<BigMovers> {
  const [largeCap, interesting, pennyStocks] = await Promise.all([
    fetchMoverCategory(DEFAULT_MOVER_FILTERS.largeCap, scope, signal, 4),
    fetchMoverCategory(DEFAULT_MOVER_FILTERS.interesting, scope, signal, 4),
    fetchMoverCategory(DEFAULT_MOVER_FILTERS.pennyStocks, scope, signal, 4),
  ]);
  return { largeCap, interesting, pennyStocks };
}
