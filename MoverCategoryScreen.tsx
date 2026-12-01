import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  DEFAULT_MOVER_FILTERS,
  fetchMoversForCategory,
  type MarketMover,
  type MarketScope,
  type MoverCategory,
  type MoverFilters,
  type MoverLists,
} from './marketData';

const FAVORITES_KEY = 'marketdeck:favorites';
const FILTERS_KEY = 'marketdeck:mover-filters';
const VOLUME_OPTIONS = [
  { label: '100K', value: 100_000 },
  { label: '500K', value: 500_000 },
  { label: '1M', value: 1_000_000 },
  { label: '5M', value: 5_000_000 },
  { label: '10M', value: 10_000_000 },
];
const CHANGE_OPTIONS = [0, 2, 5, 10];
const CATEGORIES: Record<MoverCategory, { title: string; subtitle: string; icon: string }> = {
  largeCap: {
    title: 'Large-cap movers',
    subtitle: '$10B+ market cap · $5+ share price',
    icon: '📈',
  },
  interesting: {
    title: 'Interesting companies',
    subtitle: '$100M-$10B market cap · $5+ share price',
    icon: '🔎',
  },
  pennyStocks: {
    title: 'Penny stock movers',
    subtitle: 'Under $5 per share · no market-cap minimum',
    icon: '⚡',
  },
};

type Props = {
  category: MoverCategory;
  scope: MarketScope;
};

type ParsedBound = {
  value: number | undefined;
  invalid: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isOptionalBound(value: unknown) {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
}

function isMoverFilters(value: unknown): value is MoverFilters & { industry?: string } {
  if (!isRecord(value)) return false;
  return typeof value.minDailyVolume === 'number' &&
    Number.isFinite(value.minDailyVolume) &&
    value.minDailyVolume >= 0 &&
    typeof value.minChangePercent === 'number' &&
    Number.isFinite(value.minChangePercent) &&
    value.minChangePercent >= 0 &&
    isOptionalBound(value.minPrice) &&
    isOptionalBound(value.maxPrice) &&
    isOptionalBound(value.minMarketCap) &&
    isOptionalBound(value.maxMarketCap) &&
    (value.industries === undefined ||
      (Array.isArray(value.industries) &&
        value.industries.every((industry) => typeof industry === 'string'))) &&
    (value.industry === undefined || typeof value.industry === 'string');
}

function normalizeMoverFilters(value: MoverFilters & { industry?: string }): MoverFilters {
  const { industry, ...filters } = value;
  return {
    ...filters,
    industries: filters.industries ?? (industry ? [industry] : undefined),
  };
}

function parseBound(value: string, multiplier = 1): ParsedBound {
  const trimmed = value.trim();
  if (!trimmed) return { value: undefined, invalid: false };
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return { value: undefined, invalid: true };
  return { value: parsed * multiplier, invalid: false };
}

function compactNumber(value: number | null) {
  if (value === null || !Number.isFinite(value)) return 'N/A';
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.round(value).toLocaleString();
}

function ChoiceButton({
  label,
  accessibilityLabel,
  selected,
  negative = false,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  selected: boolean;
  negative?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.choiceButton,
        selected && (negative ? styles.choiceButtonSelectedNegative : styles.choiceButtonSelected),
      ]}
    >
      <Text
        style={[
          styles.choiceText,
          selected && (negative ? styles.choiceTextSelectedNegative : styles.choiceTextSelected),
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function MoverCard({
  mover,
  direction,
  isLeader,
  favorite,
  onSelect,
  onToggleFavorite,
}: {
  mover: MarketMover;
  direction: 'gainers' | 'losers';
  isLeader: boolean;
  favorite: boolean;
  onSelect?: () => void;
  onToggleFavorite: () => void;
}) {
  const isLoser = direction === 'losers';
  const priceLabel = mover.price.toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const marketCapLabel = compactNumber(mover.marketCap);
  const details = (
    <>
      <Text style={styles.moverSymbol} numberOfLines={1}>{mover.symbol}</Text>
      <Text style={styles.moverName} numberOfLines={1}>{mover.name}</Text>
      <Text style={styles.moverIndustry} numberOfLines={1}>
        {mover.industry ?? 'Industry unavailable'}
      </Text>
      <Text style={styles.moverCountry} numberOfLines={1}>
        {mover.country ?? 'Market unavailable'}
      </Text>
      <Text style={[styles.moverChange, isLoser && styles.moverChangeNegative]}>
        {mover.changePercent > 0 ? '+' : ''}{mover.changePercent.toFixed(2)}%
      </Text>
      <Text style={styles.moverMeta}>
        {priceLabel}{' · Vol '}{compactNumber(mover.dailyVolume)}
      </Text>
      <Text style={styles.moverMeta}>Cap {marketCapLabel}</Text>
    </>
  );

  return (
    <View
      style={[
        styles.moverCard,
        isLoser ? styles.loserCard : styles.gainerCard,
        isLeader && styles.leaderCard,
      ]}
    >
      <View style={styles.cardHeader}>
        <Text style={[styles.leaderBadge, isLoser && styles.loserBadge]}>
          {isLeader ? (isLoser ? 'TOP LOSER' : 'TOP GAINER') : 'DAILY MOVE'}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={favorite
            ? `Remove ${mover.symbol} from favourites`
            : `Add ${mover.symbol} to favourites`}
          accessibilityState={{ selected: favorite }}
          onPress={onToggleFavorite}
          style={styles.favoriteButton}
        >
          <Text style={[styles.favoriteStar, favorite && styles.favoriteStarSelected]}>★</Text>
        </Pressable>
      </View>
      {onSelect ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${mover.symbol}, ${mover.changePercent.toFixed(2)} percent`}
          onPress={onSelect}
        >
          {details}
        </Pressable>
      ) : (
        <View>{details}</View>
      )}
    </View>
  );
}

export default function MoverCategoryScreen({ category, scope }: Props) {
  const router = useRouter();
  const defaultFilters = DEFAULT_MOVER_FILTERS[category];
  const [filters, setFilters] = useState<MoverFilters>(() => ({ ...defaultFilters }));
  const [draftFilters, setDraftFilters] = useState<MoverFilters>(() => ({ ...defaultFilters }));
  const [filtersLoaded, setFiltersLoaded] = useState(false);
  const [filtersStorageError, setFiltersStorageError] = useState<string | null>(null);
  const [minPriceText, setMinPriceText] = useState(() => String(defaultFilters.minPrice ?? ''));
  const [maxPriceText, setMaxPriceText] = useState(() => String(defaultFilters.maxPrice ?? ''));
  const [minMarketCapText, setMinMarketCapText] = useState(
    () => String((defaultFilters.minMarketCap ?? 0) / 1_000_000 || ''),
  );
  const [maxMarketCapText, setMaxMarketCapText] = useState(
    () => String((defaultFilters.maxMarketCap ?? 0) / 1_000_000 || ''),
  );
  const [direction, setDirection] = useState<'gainers' | 'losers'>('gainers');
  const [results, setResults] = useState<MoverLists | null>(null);
  const [industries, setIndustries] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const defaults = { ...DEFAULT_MOVER_FILTERS[category] };
    setFiltersLoaded(false);
    AsyncStorage.getItem(`${FILTERS_KEY}:${category}`)
      .then((value) => {
        let saved = defaults;
        if (value) {
          const parsed: unknown = JSON.parse(value);
          if (!isMoverFilters(parsed)) {
            throw new Error('Saved mover filters have an invalid format.');
          }
          saved = { ...defaults, ...normalizeMoverFilters(parsed) };
        }
        if (!active) return;
        setFilters(saved);
        setDraftFilters(saved);
        setMinPriceText(String(saved.minPrice ?? ''));
        setMaxPriceText(String(saved.maxPrice ?? ''));
        setMinMarketCapText(String((saved.minMarketCap ?? 0) / 1_000_000 || ''));
        setMaxMarketCapText(String((saved.maxMarketCap ?? 0) / 1_000_000 || ''));
        if (saved.industries?.length) setIndustries(saved.industries);
      })
      .catch((error: unknown) => {
        console.error('Could not load mover filters.', error);
        if (active) {
          setFiltersStorageError('Could not load saved filters. Using defaults for this visit.');
          setFilters(defaults);
          setDraftFilters(defaults);
        }
      })
      .finally(() => {
        if (active) setFiltersLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [category]);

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
          if (active) setStorageError('Could not load saved favourites.');
        });
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    if (!filtersLoaded) return;

    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadError(null);
    fetchMoversForCategory(filters, scope, controller.signal, 50)
      .then((result) => {
        if (!active) return;
        setResults(result);
        setIndustries((current) => [...new Set([
          ...current,
          ...[...result.gainers, ...result.losers]
            .map((mover) => mover.industry)
            .filter((industry): industry is string => Boolean(industry)),
        ])].sort());
      })
      .catch((error: unknown) => {
        if (active && !controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Could not load market movers.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    category,
    filters,
    filtersLoaded,
    reloadKey,
    scope,
  ]);

  async function toggleFavorite(symbol: string) {
    const next = favorites.includes(symbol)
      ? favorites.filter((item) => item !== symbol)
      : [...favorites, symbol];
    setFavorites(next);
    setStorageError(null);
    try {
      await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch (error) {
      console.error('Could not save favourites.', error);
      setFavorites(favorites);
      setStorageError('Could not save this favourite. Please try again.');
    }
  }

  function resetFilterDraft() {
    const defaults = { ...DEFAULT_MOVER_FILTERS[category] };
    setDraftFilters(defaults);
    setMinPriceText(String(defaults.minPrice ?? ''));
    setMaxPriceText(String(defaults.maxPrice ?? ''));
    setMinMarketCapText(String((defaults.minMarketCap ?? 0) / 1_000_000 || ''));
    setMaxMarketCapText(String((defaults.maxMarketCap ?? 0) / 1_000_000 || ''));
  }

  async function applyFilters() {
    const minPrice = parseBound(minPriceText);
    const maxPrice = parseBound(maxPriceText);
    const minMarketCap = parseBound(minMarketCapText, 1_000_000);
    const maxMarketCap = parseBound(maxMarketCapText, 1_000_000);
    const invalid = [minPrice, maxPrice, minMarketCap, maxMarketCap].some(
      (bound) => bound.invalid,
    );
    if (
      invalid ||
      (minPrice.value !== undefined && maxPrice.value !== undefined &&
        minPrice.value > maxPrice.value) ||
      (minMarketCap.value !== undefined && maxMarketCap.value !== undefined &&
        minMarketCap.value > maxMarketCap.value)
    ) {
      setFilterError('Use non-negative numbers and make sure each minimum is no greater than its maximum.');
      return;
    }

    const next = {
      ...draftFilters,
      minPrice: minPrice.value,
      maxPrice: maxPrice.value,
      minMarketCap: minMarketCap.value,
      maxMarketCap: maxMarketCap.value,
    };
    setFilterError(null);
    setFilters(next);
    setFilterOpen(false);
    setFiltersStorageError(null);
    try {
      await AsyncStorage.setItem(`${FILTERS_KEY}:${category}`, JSON.stringify(next));
    } catch (error) {
      console.error('Could not save mover filters.', error);
      setFiltersStorageError('Could not save your filters. They will reset next time.');
    }
  }

  function openChart(mover: MarketMover) {
    router.push({
      pathname: '/chart',
      params: {
        symbol: mover.symbol,
        name: mover.name,
        exchange: mover.exchange,
        type: mover.type,
      },
    });
  }

  const movers = results?.[direction] ?? [];
  const selectedIndustries = draftFilters.industries ?? [];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to dashboard"
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Text style={styles.backText}>‹  Dashboard</Text>
            </Pressable>
            <Text style={styles.attribution}>TradingView data</Text>
          </View>

          <View style={styles.headingRow}>
            <Text style={styles.headingIcon}>{CATEGORIES[category].icon}</Text>
            <Text style={styles.heading}>{CATEGORIES[category].title}</Text>
          </View>
          <Text style={styles.subtitle}>{CATEGORIES[category].subtitle}</Text>
          <Text style={styles.changeNote}>Daily change is measured against the previous close.</Text>
          {scope.region === 'asia' ? (
            <Text style={styles.marketNote}>
              Asian Markets is movers-only; chart navigation is disabled.
            </Text>
          ) : null}
          {filtersStorageError ? <Text style={styles.errorText}>{filtersStorageError}</Text> : null}
          {storageError ? <Text style={styles.errorText}>{storageError}</Text> : null}

          <View style={styles.directionSwitch}>
            {(['gainers', 'losers'] as const).map((value) => {
              const selected = direction === value;
              const label = value === 'gainers' ? 'Top gainers ▲' : 'Top losers ▼';
              return (
                <ChoiceButton
                  key={value}
                  label={label}
                  accessibilityLabel={value === 'gainers' ? 'Top gainers' : 'Top losers'}
                  selected={selected}
                  negative={value === 'losers'}
                  onPress={() => setDirection(value)}
                />
              );
            })}
          </View>

          {loading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator color={direction === 'losers' ? '#f27878' : '#70d6a6'} />
              <Text style={styles.message}>Loading {direction}...</Text>
            </View>
          ) : loadError ? (
            <View style={styles.errorRow}>
              <Text style={styles.errorText}>{loadError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setReloadKey((key) => key + 1)}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : movers.length === 0 ? (
            <Text style={styles.message}>No stocks match these filters.</Text>
          ) : (
            <View style={styles.moversGrid}>
              {movers.map((mover, index) => (
                <MoverCard
                  key={mover.symbol}
                  mover={mover}
                  direction={direction}
                  isLeader={index === 0}
                  favorite={favorites.includes(mover.symbol)}
                  onSelect={scope.region === 'asia' ? undefined : () => openChart(mover)}
                  onToggleFavorite={() => void toggleFavorite(mover.symbol)}
                />
              ))}
            </View>
          )}
        </ScrollView>

        {filterOpen && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close filters"
              onPress={() => setFilterOpen(false)}
              style={styles.filterBackdrop}
            />
            <View style={styles.filterPanel}>
              <View style={styles.filterPanelHeader}>
                <Text style={styles.filterTitle}>Adjust filters</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close filters"
                  onPress={() => setFilterOpen(false)}
                  style={styles.closeButton}
                >
                  <Text style={styles.closeIcon}>×</Text>
                </Pressable>
              </View>
              <View style={styles.filterActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Reset filters"
                  onPress={resetFilterDraft}
                  style={styles.resetButton}
                >
                  <Text style={styles.resetButtonText}>Reset</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Apply filters"
                  onPress={() => void applyFilters()}
                  style={styles.applyButton}
                >
                  <Text style={styles.applyButtonText}>Apply filters</Text>
                </Pressable>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled">
                <Text style={styles.filterLabel}>Minimum daily volume</Text>
                <View style={styles.choiceRow}>
                  {VOLUME_OPTIONS.map((option) => (
                    <ChoiceButton
                      key={option.value}
                      label={option.label}
                      accessibilityLabel={`Minimum volume ${option.label} shares`}
                      selected={draftFilters.minDailyVolume === option.value}
                      onPress={() => setDraftFilters((current) => ({
                        ...current,
                        minDailyVolume: option.value,
                      }))}
                    />
                  ))}
                </View>

                <Text style={styles.filterLabel}>Minimum daily move</Text>
                <View style={styles.choiceRow}>
                  {CHANGE_OPTIONS.map((value) => (
                    <ChoiceButton
                      key={value}
                      label={`${value}%`}
                      accessibilityLabel={`Minimum move ${value}%`}
                      selected={draftFilters.minChangePercent === value}
                      onPress={() => setDraftFilters((current) => ({
                        ...current,
                        minChangePercent: value,
                      }))}
                    />
                  ))}
                </View>

                <Text style={styles.filterLabel}>Industry</Text>
                <View style={styles.choiceRow}>
                  <ChoiceButton
                    label="All"
                    accessibilityLabel="All industries"
                    selected={selectedIndustries.length === 0}
                    onPress={() => setDraftFilters((current) => ({
                      ...current,
                      industries: undefined,
                    }))}
                  />
                  {industries.map((industry) => (
                    <ChoiceButton
                      key={industry}
                      label={industry}
                      accessibilityLabel={`Industry ${industry}`}
                      selected={selectedIndustries.includes(industry)}
                      onPress={() => setDraftFilters((current) => {
                        const selected = current.industries ?? [];
                        const next = selected.includes(industry)
                          ? selected.filter((item) => item !== industry)
                          : [...selected, industry];
                        return { ...current, industries: next.length ? next : undefined };
                      })}
                    />
                  ))}
                </View>

                <Text style={styles.filterLabel}>Share price (USD)</Text>
                <View style={styles.boundRow}>
                  <TextInput
                    accessibilityLabel="Minimum share price"
                    keyboardType="decimal-pad"
                    onChangeText={setMinPriceText}
                    placeholder="No minimum"
                    placeholderTextColor="#777f90"
                    style={styles.boundInput}
                    value={minPriceText}
                  />
                  <Text style={styles.boundSeparator}>to</Text>
                  <TextInput
                    accessibilityLabel="Maximum share price"
                    keyboardType="decimal-pad"
                    onChangeText={setMaxPriceText}
                    placeholder="No maximum"
                    placeholderTextColor="#777f90"
                    style={styles.boundInput}
                    value={maxPriceText}
                  />
                </View>

                <Text style={styles.filterLabel}>Market cap (USD $M)</Text>
                <View style={styles.boundRow}>
                  <TextInput
                    accessibilityLabel="Minimum market cap in millions"
                    keyboardType="decimal-pad"
                    onChangeText={setMinMarketCapText}
                    placeholder="No minimum"
                    placeholderTextColor="#777f90"
                    style={styles.boundInput}
                    value={minMarketCapText}
                  />
                  <Text style={styles.boundSeparator}>to</Text>
                  <TextInput
                    accessibilityLabel="Maximum market cap in millions"
                    keyboardType="decimal-pad"
                    onChangeText={setMaxMarketCapText}
                    placeholder="No maximum"
                    placeholderTextColor="#777f90"
                    style={styles.boundInput}
                    value={maxMarketCapText}
                  />
                </View>

                {filterError ? <Text style={styles.errorText}>{filterError}</Text> : null}
              </ScrollView>
            </View>
          </>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={filterOpen ? 'Close filters' : 'Open filters'}
          onPress={() => setFilterOpen((open) => !open)}
          style={styles.filterButton}
        >
          <Text style={styles.filterIcon}>{filterOpen ? '×' : '☷'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#10141d' },
  screen: { flex: 1, backgroundColor: '#10141d' },
  container: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 92 },
  header: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: { paddingVertical: 8, paddingRight: 12 },
  backText: { color: '#70d6a6', fontSize: 14, fontWeight: '700' },
  attribution: { color: '#596276', fontSize: 10 },
  heading: { color: '#f7f8fb', fontSize: 23, fontWeight: '800', marginTop: 4 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  headingIcon: { fontSize: 22 },
  subtitle: { color: '#818b9d', fontSize: 12, marginTop: 4, marginBottom: 14 },
  changeNote: { color: '#707b8e', fontSize: 10, marginTop: -8, marginBottom: 12 },
  marketNote: { color: '#8993a6', fontSize: 10, marginBottom: 3 },
  directionSwitch: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choiceButton: {
    minHeight: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#303849',
    backgroundColor: '#171d29',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  choiceButtonSelected: { borderColor: '#70d6a6', backgroundColor: '#173128' },
  choiceButtonSelectedNegative: { borderColor: '#f27878', backgroundColor: '#3a2026' },
  choiceText: { color: '#8993a6', fontSize: 11, fontWeight: '700' },
  choiceTextSelected: { color: '#70d6a6' },
  choiceTextSelectedNegative: { color: '#f27878' },
  message: { color: '#8993a6', fontSize: 13, paddingVertical: 18, textAlign: 'center' },
  loadingState: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  errorText: { color: '#f27878', fontSize: 12, marginTop: 8 },
  errorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  retryText: { color: '#70d6a6', fontWeight: '700', padding: 10 },
  moversGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  moverCard: {
    width: '48%',
    minHeight: 168,
    borderRadius: 13,
    borderWidth: 1,
    padding: 10,
  },
  gainerCard: { borderColor: '#27523f', backgroundColor: '#14231e' },
  loserCard: { borderColor: '#5a3038', backgroundColor: '#27181d' },
  leaderCard: { borderWidth: 2 },
  cardHeader: { minHeight: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  leaderBadge: { color: '#70d6a6', fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  loserBadge: { color: '#f27878' },
  favoriteButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: '#10141d',
  },
  favoriteStar: { color: '#697386', fontSize: 17 },
  favoriteStarSelected: { color: '#f4c95d' },
  moverSymbol: { color: '#f7f8fb', fontSize: 12, fontWeight: '900', marginTop: 3 },
  moverName: { color: '#dfe5f2', fontSize: 10, fontWeight: '700', marginTop: 3 },
  moverIndustry: { color: '#8993a6', fontSize: 9, marginTop: 4 },
  moverCountry: { color: '#818b9d', fontSize: 9, marginTop: 2 },
  moverChange: { color: '#70d6a6', fontSize: 15, fontWeight: '900', marginTop: 7 },
  moverChangeNegative: { color: '#f27878' },
  moverMeta: { color: '#aeb7c8', fontSize: 9, marginTop: 4 },
  filterBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  filterPanel: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 78,
    maxHeight: '78%',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#303849',
    backgroundColor: '#202736',
    padding: 14,
    zIndex: 20,
    elevation: 18,
  },
  filterPanelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filterTitle: { color: '#f7f8fb', fontSize: 15, fontWeight: '800' },
  closeButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  closeIcon: { color: '#8993a6', fontSize: 24 },
  filterLabel: { color: '#8993a6', fontSize: 11, fontWeight: '700', marginTop: 13, marginBottom: 6 },
  boundRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  boundInput: {
    flex: 1,
    height: 40,
    borderRadius: 9,
    backgroundColor: '#171d29',
    color: '#f7f8fb',
    borderWidth: 1,
    borderColor: '#303849',
    paddingHorizontal: 10,
    fontSize: 13,
  },
  boundSeparator: { color: '#8993a6', fontSize: 11 },
  filterActions: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 14, marginBottom: 8 },
  resetButton: {
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#3a4458',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  resetButtonText: { color: '#aeb7c8', fontWeight: '700', fontSize: 12 },
  applyButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: '#214d3d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyButtonText: { color: '#8ce0b8', fontWeight: '800', fontSize: 13 },
  filterButton: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#214d3d',
    borderWidth: 1,
    borderColor: '#70d6a6',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
    elevation: 12,
  },
  filterIcon: { color: '#b8f1d4', fontSize: 24, fontWeight: '700' },
});
