import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  DEFAULT_MARKET_SCOPE,
  fetchBigMovers,
  searchTickers,
  type Market,
  type MoverCategory,
  type MoverLists,
  type MarketRegion,
  type MarketScope,
} from './marketData';

const FAVORITES_KEY = 'marketdeck:favorites';
const MOVER_CATEGORIES = [
  {
    key: 'largeCap',
    title: 'Large-cap movers',
    subtitle: '$10B+ market cap · $5+ share price',
    icon: '📈',
  },
  {
    key: 'interesting',
    title: 'Interesting companies',
    subtitle: '$100M-$10B market cap · $5+ share price',
    icon: '🔎',
  },
  {
    key: 'pennyStocks',
    title: 'Penny stock movers',
    subtitle: 'Under $5 per share · no market-cap minimum',
    icon: '⚡',
  },
] as const;
const MARKET_OPTIONS: { region: MarketRegion; label: string; icon: string }[] = [
  { region: 'international', label: 'International', icon: '🌐' },
  { region: 'uk', label: 'UK', icon: '🇬🇧' },
  { region: 'eu', label: 'EU', icon: '🇪🇺' },
  { region: 'usa', label: 'USA', icon: '🇺🇸' },
  { region: 'asia', label: 'Asian Markets', icon: '🇰🇷 🇯🇵' },
];
type MoverCategoryCardProps = {
  category: (typeof MOVER_CATEGORIES)[number];
  lists: MoverLists;
  onPress: () => void;
};

function MoverCategoryCard({ category, lists, onPress }: MoverCategoryCardProps) {
  const topGainer = lists.gainers[0];
  const topLoser = lists.losers[0];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${category.title}`}
      onPress={onPress}
      style={styles.moverCategoryCard}
    >
      <View style={styles.moverCategoryHeader}>
        <View style={styles.moverCategoryIdentity}>
          <Text style={styles.moverCategoryIcon}>{category.icon}</Text>
          <View>
            <Text style={styles.moverCategoryTitle}>{category.title}</Text>
            <Text style={styles.moverCategorySubtitle}>{category.subtitle}</Text>
          </View>
        </View>
        <Text style={styles.openCategoryIcon}>›</Text>
      </View>
      <Text style={[styles.categorySummary, styles.gainerSummary]}>
        {topGainer
          ? `▲ Gainer: ${topGainer.symbol} +${topGainer.changePercent.toFixed(2)}%`
          : 'No qualifying gainers'}
      </Text>
      <Text style={[styles.categorySummary, styles.loserSummary]}>
        {topLoser
          ? `▼ Loser: ${topLoser.symbol} ${topLoser.changePercent.toFixed(2)}%`
          : 'No qualifying losers'}
      </Text>
    </Pressable>
  );
}

export default function App() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<Market[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [movers, setMovers] = useState<Awaited<ReturnType<typeof fetchBigMovers>> | null>(null);
  const [moversLoading, setMoversLoading] = useState(true);
  const [moversError, setMoversError] = useState<string | null>(null);
  const [moversReloadKey, setMoversReloadKey] = useState(0);
  const [marketScope, setMarketScope] = useState<MarketScope>(DEFAULT_MARKET_SCOPE);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      AsyncStorage.getItem(FAVORITES_KEY)
        .then((value) => {
          if (!active || !value) return;
          const saved: unknown = JSON.parse(value);
          if (Array.isArray(saved)) {
            setFavorites(saved.filter((item): item is string => typeof item === 'string'));
          }
        })
        .catch((error: unknown) => {
          console.error('Could not load favourites.', error);
          if (active) setFavoritesError('Could not load saved favourites.');
        });
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadMovers() {
      setMoversLoading(true);
      setMoversError(null);
      try {
        const result = await fetchBigMovers(controller.signal, marketScope);
        if (active) setMovers(result);
      } catch (error) {
        if (active && !controller.signal.aborted) {
          setMoversError(error instanceof Error ? error.message : 'Could not load market movers.');
        }
      } finally {
        if (active) setMoversLoading(false);
      }
    }

    void loadMovers();
    return () => {
      active = false;
      controller.abort();
    };
  }, [marketScope, moversReloadKey]);

  useEffect(() => {
    const normalizedQuery = query.trim();
    if (!searchOpen || normalizedQuery.length < 2) return;

    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const results = await searchTickers(normalizedQuery, controller.signal, marketScope);
        if (!controller.signal.aborted) setSearchResults(results);
      } catch (error) {
        if (!controller.signal.aborted) {
          setSearchError(error instanceof Error ? error.message : 'Ticker search failed.');
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [marketScope, query, searchOpen]);

  async function toggleFavorite(symbol: string) {
    const next = favorites.includes(symbol)
      ? favorites.filter((item) => item !== symbol)
      : [...favorites, symbol];
    setFavorites(next);
    setFavoritesError(null);
    try {
      await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch (error) {
      console.error('Could not save favourites.', error);
      setFavorites(favorites);
      setFavoritesError('Could not save this favourite. Please try again.');
    }
  }

  function openCustomSymbol() {
    const symbol = query.trim().toUpperCase();
    if (!symbol) return;
    openChart({
      symbol,
      name: symbol.includes(':') ? symbol.split(':')[1] : symbol,
      exchange: symbol.includes(':') ? symbol.split(':')[0] : 'TradingView',
      type: 'Ticker',
    });
    setQuery('');
    setSearchOpen(false);
    setSearchResults([]);
    setSearchLoading(false);
  }

  function openChart(market: Market) {
    if (marketScope.region === 'asia') return;
    router.push({
      pathname: '/chart',
      params: {
        symbol: market.symbol,
        name: market.name,
        exchange: market.exchange,
        type: market.type,
      },
    });
  }

  function openMoverCategory(category: MoverCategory) {
    router.push({
      pathname: '/movers',
      params: {
        category,
        region: marketScope.region,
        excludeUSA: marketScope.excludeUSA ? 'true' : 'false',
      },
    });
  }

  function selectMarketRegion(region: MarketRegion) {
    setMarketScope((current) => ({ ...current, region }));
  }

  function toggleSearch() {
    const nextOpen = !searchOpen;
    setSearchOpen(nextOpen);
    if (!nextOpen) {
      setQuery('');
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError(null);
    }
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    setSearchResults([]);
    setSearchError(null);
    setSearchLoading(value.trim().length >= 2);
  }

  function selectMarket(market: Market) {
    setQuery('');
    setSearchOpen(false);
    setSearchResults([]);
    openChart(market);
  }

  function selectFavorite(symbol: string) {
    openChart({
      symbol,
      name: symbol.includes(':') ? symbol.split(':').pop() ?? symbol : symbol,
      exchange: symbol.includes(':') ? symbol.split(':')[0] : 'TradingView',
      type: 'Ticker',
    });
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={styles.container}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>MARKETDECK</Text>
            <Text style={styles.heading}>Dashboard</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search tickers"
            style={styles.searchButton}
            onPress={toggleSearch}
          >
            <Text style={styles.searchIcon}>⌕</Text>
          </Pressable>
        </View>

        {searchOpen && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close ticker search"
            onPress={toggleSearch}
            style={styles.searchBackdrop}
          />
        )}

        {searchOpen && (
          <View style={styles.searchPanel}>
            <TextInput
              value={query}
              onChangeText={handleQueryChange}
              placeholder="Search ticker or company..."
              placeholderTextColor="#777f90"
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.searchInput}
              returnKeyType="go"
              onSubmitEditing={openCustomSymbol}
            />
            <FlatList
              data={searchResults}
              keyExtractor={(item) => item.symbol}
              keyboardShouldPersistTaps="handled"
              style={styles.results}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.resultRow}
                  onPress={() => selectMarket(item)}
                >
                  <View>
                    <Text style={styles.resultName}>{item.name}</Text>
                    <Text style={styles.resultSymbol}>
                      {item.symbol} · {item.exchange} · {item.type}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${item.symbol} to favourites`}
                    hitSlop={12}
                    onPress={() => toggleFavorite(item.symbol)}
                  >
                    <Text style={favorites.includes(item.symbol) ? styles.starActive : styles.star}>
                      ★
                    </Text>
                  </Pressable>
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={styles.searchMessage}>
                  {query.trim().length < 2
                    ? 'Type at least 2 characters to search.'
                    : searchLoading
                      ? 'Searching tickers...'
                      : searchError ?? 'No matching tickers.'}
                </Text>
              }
              ListFooterComponent={
                query.trim() ? (
                  <Pressable style={styles.customResult} onPress={openCustomSymbol}>
                    <Text style={styles.customText}>Open ticker {query.trim().toUpperCase()}</Text>
                  </Pressable>
                ) : undefined
              }
            />
          </View>
        )}

        <ScrollView
          style={styles.dashboardScroll}
          contentContainerStyle={styles.dashboardContent}
          keyboardShouldPersistTaps="handled"
        >
        <View style={styles.moversSection}>
          <View style={styles.marketSection}>
            <View style={styles.marketSectionHeading}>
              <Text style={styles.sectionHeadingIcon}>🌍</Text>
              <Text style={styles.marketSectionTitle}>Markets</Text>
            </View>
            <FlatList
              horizontal
              data={MARKET_OPTIONS}
              keyExtractor={(item) => item.region}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.marketOptions}
              renderItem={({ item }) => {
                const selected = marketScope.region === item.region;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label} market`}
                    accessibilityState={{ selected }}
                    onPress={() => selectMarketRegion(item.region)}
                    style={[styles.marketOption, selected && styles.marketOptionSelected]}
                  >
                    <Text style={styles.marketOptionIcon}>{item.icon}</Text>
                    <Text style={[styles.marketOptionLabel, selected && styles.marketOptionLabelSelected]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              }}
            />
            {marketScope.region === 'international' && (
              <View style={styles.excludeUSA}>
                <Text style={styles.excludeUSAText}>Exclude USA</Text>
                <Switch
                  accessibilityRole="switch"
                  accessibilityLabel="Exclude USA from international markets"
                  value={marketScope.excludeUSA}
                  onValueChange={(excludeUSA) => setMarketScope((current) => ({
                    ...current,
                    excludeUSA,
                  }))}
                  trackColor={{ false: '#303849', true: '#70d6a6' }}
                  thumbColor="#f7f8fb"
                  ios_backgroundColor="#303849"
                />
              </View>
            )}
            {marketScope.region === 'asia' ? (
              <Text style={styles.marketNote}>
                Asian Markets shows movers only; chart navigation is disabled.
              </Text>
            ) : null}
          </View>

          {moversLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color="#70d6a6" />
              <Text style={styles.moversMessage}>Loading market movers...</Text>
            </View>
          ) : moversError ? (
            <View style={styles.moversError}>
              <Text style={styles.moversMessage}>{moversError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMoversReloadKey((key) => key + 1)}
              >
                <Text style={styles.customText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            movers && (
              <>
                {MOVER_CATEGORIES.map((category) => (
                  <MoverCategoryCard
                    key={category.key}
                    category={category}
                    lists={movers[category.key]}
                    onPress={() => openMoverCategory(category.key)}
                  />
                ))}
              </>
            )
          )}
          <Text style={styles.dataAttribution}>Market data from TradingView</Text>
        </View>

        {favorites.length > 0 && (
          <View style={styles.favoritesSection}>
            <View style={styles.favoritesHeading}>
              <Text style={styles.sectionHeadingIcon}>★</Text>
              <Text style={styles.sectionTitle}>Favourites</Text>
            </View>
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={favorites}
              keyExtractor={(item) => item}
              contentContainerStyle={styles.favoritesList}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.favoriteChip}
                  onPress={() => selectFavorite(item)}
                >
                  <Text style={styles.favoriteChipText}>{item}</Text>
                </Pressable>
              )}
            />
          </View>
        )}
        {favoritesError ? <Text style={styles.favoriteError}>{favoritesError}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Discuss"
            onPress={() => router.push('/discuss')}
            style={styles.discussCard}
          >
            <View style={styles.discussIconWrap}>
              <Text style={styles.discussIcon}>💬</Text>
            </View>
            <View style={styles.discussCopy}>
              <Text style={styles.discussTitle}>Discuss</Text>
              <Text style={styles.discussSubtitle}>Investor conversations · Coming soon</Text>
            </View>
            <Text style={styles.openCategoryIcon}>›</Text>
          </Pressable>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#10141d' },
  container: { flex: 1, backgroundColor: '#10141d', paddingHorizontal: 18 },
  dashboardScroll: { flex: 1 },
  dashboardContent: { paddingBottom: 20 },
  header: {
    height: 82,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: { color: '#7f8ba4', fontSize: 10, letterSpacing: 2.4, fontWeight: '800' },
  heading: { color: '#f7f8fb', fontSize: 25, fontWeight: '700', marginTop: 3 },
  searchButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#1b2230',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchIcon: { color: '#dfe5f2', fontSize: 27, lineHeight: 29, marginTop: -3 },
  searchPanel: {
    position: 'absolute',
    zIndex: 20,
    top: 74,
    left: 18,
    right: 18,
    maxHeight: 430,
    borderRadius: 18,
    backgroundColor: '#202736',
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 12,
  },
  searchBackdrop: {
    position: 'absolute',
    top: 82,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  searchInput: {
    height: 50,
    borderRadius: 12,
    backgroundColor: '#171d29',
    color: '#f7f8fb',
    paddingHorizontal: 15,
    fontSize: 16,
  },
  results: { marginTop: 8 },
  searchMessage: { color: '#8993a6', fontSize: 13, paddingVertical: 18, textAlign: 'center' },
  resultRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomColor: '#303849',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  resultName: { color: '#f7f8fb', fontSize: 15, fontWeight: '700' },
  resultSymbol: { color: '#8993a6', fontSize: 12, marginTop: 4 },
  star: { color: '#596276', fontSize: 20 },
  starActive: { color: '#f4c95d', fontSize: 20 },
  customResult: { height: 58, justifyContent: 'center' },
  customText: { color: '#70d6a6', fontSize: 14, fontWeight: '700' },
  moversSection: { paddingTop: 10, paddingBottom: 8 },
  marketSection: { marginBottom: 8 },
  marketSectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sectionHeadingIcon: { fontSize: 14 },
  marketSectionTitle: { color: '#818b9d', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  marketOptions: { alignItems: 'center', gap: 7, paddingVertical: 8 },
  marketOption: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#303849',
    backgroundColor: '#171d29',
    paddingHorizontal: 10,
    gap: 5,
  },
  marketOptionSelected: { borderColor: '#70d6a6', backgroundColor: '#173128' },
  marketOptionIcon: { fontSize: 16 },
  marketOptionLabel: { color: '#8993a6', fontSize: 10, fontWeight: '700' },
  marketOptionLabelSelected: { color: '#70d6a6' },
  excludeUSA: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 2,
    paddingRight: 4,
  },
  excludeUSAText: { color: '#8993a6', fontSize: 11 },
  marketNote: { color: '#aeb7c8', fontSize: 11, marginTop: 4 },
  moversHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  moversTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  moverCategoryCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#303849',
    backgroundColor: '#141a25',
    marginTop: 7,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  moverCategoryHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  moverCategoryIdentity: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  moverCategoryIcon: { fontSize: 20 },
  moverCategoryTitle: { color: '#dfe5f2', fontSize: 12, fontWeight: '800' },
  moverCategorySubtitle: { color: '#8993a6', fontSize: 10, marginTop: 3 },
  openCategoryIcon: { color: '#8993a6', fontSize: 24 },
  categorySummary: { fontSize: 11, marginTop: 4 },
  gainerSummary: { color: '#70d6a6' },
  loserSummary: { color: '#f27878' },
  moversTitle: { color: '#f7f8fb', fontSize: 18, fontWeight: '800' },
  moversSubtitle: { color: '#818b9d', fontSize: 11, marginTop: 3 },
  moversMessage: { color: '#8993a6', fontSize: 12, paddingVertical: 12 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  moversError: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dataAttribution: { color: '#596276', fontSize: 10, marginTop: 8 },
  favoriteError: { color: '#f27878', fontSize: 12, marginTop: 8 },
  favoritesSection: { height: 82 },
  favoritesHeading: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10 },
  sectionTitle: {
    color: '#818b9d',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  favoritesList: { alignItems: 'center', paddingVertical: 8, gap: 8 },
  favoriteChip: {
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#303849',
    backgroundColor: '#171d29',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  favoriteChipText: { color: '#dfe5f2', fontSize: 11, fontWeight: '700' },
  discussCard: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#343c50',
    backgroundColor: '#171d29',
  },
  discussIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#292540',
  },
  discussIcon: { fontSize: 20 },
  discussCopy: { flex: 1 },
  discussTitle: { color: '#f7f8fb', fontSize: 14, fontWeight: '800' },
  discussSubtitle: { color: '#8993a6', fontSize: 10, marginTop: 3 },
});
