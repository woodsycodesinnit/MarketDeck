import {
  fetchBigMovers,
  fetchMarketPrice,
  fetchMoversForCategory,
  searchTickers,
} from './marketData';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('market data API', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('searches symbols and company names and removes duplicate matches', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as {
        filter: { left: string }[];
      };
      const isSymbolSearch = request.filter[0].left === 'name';
      return jsonResponse({
        data: [({
          s: 'NASDAQ:AAPL',
          d: ['AAPL', 'Apple Inc.', 'stock', 'NASDAQ'],
        }), ...(isSymbolSearch ? [] : [{
          s: 'NASDAQ:AAPU',
          d: ['AAPU', 'Direxion Apple ETF', 'fund', 'NASDAQ'],
        }])],
      });
    });

    await expect(searchTickers('Apple')).resolves.toEqual([
      {
        symbol: 'NASDAQ:AAPL',
        name: 'Apple Inc.',
        exchange: 'NASDAQ',
        type: 'stock',
      },
      {
        symbol: 'NASDAQ:AAPU',
        name: 'Direxion Apple ETF',
        exchange: 'NASDAQ',
        type: 'fund',
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetches the current price for the exact TradingView symbol', async () => {
    let requestBody: {
      filter: { left: string; operation: string; right: string | number | string[] }[];
      columns: string[];
    } | undefined;
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      requestBody = JSON.parse(String(init?.body)) as NonNullable<typeof requestBody>;
      return jsonResponse({
        data: [{ s: 'COINBASE:BTCGBP', d: ['BTCGBP', 46_303] }],
      });
    });

    await expect(fetchMarketPrice('COINBASE:BTCGBP')).resolves.toBe(46_303);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://scanner.tradingview.com/global/scan',
      expect.any(Object),
    );
    expect(requestBody?.filter).toEqual([
      { left: 'name', operation: 'equal', right: 'BTCGBP' },
    ]);
    expect(requestBody?.columns).toEqual(['name', 'close']);
  });

  it('uses scanner price and market-cap filters for mover categories', async () => {
    const scanRequests: {
      filter: { left: string; operation: string; right: string | number | string[] }[];
      range: number[];
      sort: { sortBy: string; sortOrder: string };
    }[] = [];
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as (typeof scanRequests)[number];
      scanRequests.push(body);
      const isGainer = body.sort.sortOrder === 'desc';
      const maxPrice = body.filter.some((filter) =>
        filter.left === 'close' && filter.operation === 'less',
      );
      const maxMarketCap = body.filter.some((filter) =>
        filter.left === 'market_cap_basic' && filter.operation === 'less',
      );
      const category = maxPrice ? 'Penny' : maxMarketCap ? 'Interesting' : 'Large';
      const ticker = `${category}${isGainer ? 'GAIN' : 'LOSS'}`;
      return jsonResponse({
        data: [{
          s: `NASDAQ:${ticker}`,
          d: [
            ticker,
            `${category} ${isGainer ? 'Gainer' : 'Loser'} Co.`,
            'stock',
            'NASDAQ',
            'United States',
            category === 'Penny' ? 3 : 42,
            isGainer ? 6.2 : -4.1,
            2_000_000,
            category === 'Large'
              ? 20_000_000_000
              : category === 'Interesting'
                ? 2_000_000_000
                : 50_000_000,
            'Semiconductors',
          ],
        }],
      });
    });

    await expect(fetchBigMovers()).resolves.toMatchObject({
      largeCap: {
        gainers: [{ symbol: 'NASDAQ:LargeGAIN', dailyVolume: 2_000_000, country: 'United States' }],
        losers: [{ symbol: 'NASDAQ:LargeLOSS', changePercent: -4.1 }],
      },
      interesting: {
        gainers: [{ symbol: 'NASDAQ:InterestingGAIN', marketCap: 2_000_000_000 }],
        losers: [{ symbol: 'NASDAQ:InterestingLOSS' }],
      },
      pennyStocks: {
        gainers: [{ symbol: 'NASDAQ:PennyGAIN', price: 3 }],
        losers: [{ symbol: 'NASDAQ:PennyLOSS', price: 3 }],
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(scanRequests.every((request) =>
      request.filter.some((filter) =>
        filter.left === 'volume' && filter.operation === 'greater' && filter.right === 1_000_000,
      ) && request.range[1] === 4 &&
      request.filter.some((filter) => filter.left === 'close') &&
      !request.filter.some((filter) => filter.left === 'country'),
    )).toBe(true);
  });

  it('scopes market scans to the requested region and can omit the USA', async () => {
    const scanRequests: {
      filter: { left: string; operation: string; right: string | number | string[] }[];
    }[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as (typeof scanRequests)[number];
      scanRequests.push(body);
      return jsonResponse({ data: [] });
    });

    await fetchBigMovers(undefined, { region: 'eu', excludeUSA: false });
    expect(scanRequests).toHaveLength(6);
    expect(scanRequests.every((request) =>
      request.filter.some((filter) =>
        filter.left === 'country' &&
        filter.operation === 'in_range' &&
        Array.isArray(filter.right) &&
        filter.right.includes('France') &&
        filter.right.includes('Sweden'),
      ),
    )).toBe(true);

    scanRequests.length = 0;
    await fetchBigMovers(undefined, {
      region: 'international',
      excludeUSA: true,
    });
    expect(scanRequests.every((request) =>
      request.filter.some((filter) =>
        filter.left === 'country' &&
        filter.operation === 'not_in_range' &&
        Array.isArray(filter.right) &&
        filter.right.includes('United States'),
      ),
    )).toBe(true);

    scanRequests.length = 0;
    await fetchBigMovers(undefined, {
      region: 'asia',
      excludeUSA: false,
    });
    expect(scanRequests.every((request) =>
      request.filter.some((filter) =>
        filter.left === 'country' &&
        filter.operation === 'in_range' &&
        Array.isArray(filter.right) &&
        filter.right.includes('South Korea') &&
        filter.right.includes('Japan'),
      ),
    )).toBe(true);
  });

  it('applies customized filters to full category results', async () => {
    const scanRequests: {
      filter: { left: string; operation: string; right: string | number | string[] }[];
      range: number[];
      sort: { sortBy: string; sortOrder: string };
    }[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as (typeof scanRequests)[number];
      scanRequests.push(body);
      const isGainer = body.sort.sortOrder === 'desc';
      return jsonResponse({
        data: [{
          s: 'NASDAQ:TEST',
          d: [
            'TEST',
            'Test Co.',
            'stock',
            'NASDAQ',
            'United States',
            3,
            isGainer ? 4 : -4,
            6_000_000,
            null,
            'Semiconductors',
          ],
        }],
      });
    });

    await expect(fetchMoversForCategory({
      minDailyVolume: 5_000_000,
      minChangePercent: 4,
      maxPrice: 5,
      industries: ['Semiconductors', 'Technology'],
    }, { region: 'usa', excludeUSA: false })).resolves.toMatchObject({
      gainers: [{
        symbol: 'NASDAQ:TEST',
        dailyVolume: 6_000_000,
        marketCap: null,
        industry: 'Semiconductors',
      }],
      losers: [{ symbol: 'NASDAQ:TEST', changePercent: -4, marketCap: null }],
    });

    expect(scanRequests).toHaveLength(2);
    expect(scanRequests.every((request) => request.range[1] === 20)).toBe(true);
    expect(scanRequests.every((request) =>
      request.filter.some((filter) =>
        filter.left === 'volume' && filter.right === 5_000_000,
      ) &&
      request.filter.some((filter) =>
        filter.left === 'country' && filter.operation === 'equal' && filter.right === 'United States',
      ) &&
      request.filter.some((filter) =>
        filter.left === 'industry' &&
        filter.operation === 'in_range' &&
        Array.isArray(filter.right) &&
        filter.right.includes('Semiconductors') &&
        filter.right.includes('Technology'),
      ) &&
      request.filter.some((filter) =>
        filter.left === 'close' && filter.operation === 'less' && filter.right === 5,
      ),
    )).toBe(true);
    expect(scanRequests.map((request) =>
      request.filter.find((filter) => filter.left === 'change'),
    )).toEqual([
      { left: 'change', operation: 'egreater', right: 4 },
      { left: 'change', operation: 'eless', right: -4 },
    ]);
  });

  it('keeps Asian markets combined and applies price thresholds in the scan', async () => {
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as {
        sort: { sortOrder: string };
      };
      const isGainer = body.sort.sortOrder === 'desc';
      return jsonResponse({
        data: [{
          s: 'KRX:ABOVE',
          d: ['ABOVE', 'Above threshold', 'stock', 'KRX', 'South Korea', 10_000,
            isGainer ? 6 : -6, 2_000_000, 20_000_000_000, 'Technology'],
        }],
      });
    });

    await expect(fetchMoversForCategory({
      minDailyVolume: 1_000_000,
      minChangePercent: 0,
      minPrice: 5,
    }, { region: 'asia', excludeUSA: false }, undefined, 10)).resolves
      .toMatchObject({
        gainers: [{ symbol: 'KRX:ABOVE' }],
        losers: [{ symbol: 'KRX:ABOVE' }],
      });

    const scanRequests = jest.mocked(globalThis.fetch).mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)) as {
        filter: { left: string; operation: string; right: string | number | string[] }[];
      },
    );
    expect(scanRequests.every((request) =>
      request.filter.some((filter) =>
        filter.left === 'country' &&
        Array.isArray(filter.right) &&
        filter.right.includes('Japan') &&
        filter.right.includes('South Korea'),
      ) &&
      request.filter.some((filter) =>
        filter.left === 'close' && filter.operation === 'egreater' && filter.right === 5,
      ),
    )).toBe(true);
  });
});
