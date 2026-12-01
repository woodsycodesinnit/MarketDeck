import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { fetchMarketPrice } from './marketData';

const FAVORITES_KEY = 'marketdeck:favorites';
const CHART_INTERVALS = [
  { label: '1m', value: '1' },
  { label: '5m', value: '5' },
  { label: '15m', value: '15' },
  { label: '1h', value: '60' },
  { label: '4h', value: '240' },
  { label: '1D', value: 'D' },
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function chartHtml(symbol: string, interval: string) {
  return `<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
    <style>
      html,body,#chart { width:100%;height:100%;margin:0;background:#171d29;overflow:hidden }
    </style>
  </head>
  <body>
    <div id="chart"></div>
    <script src="https://s3.tradingview.com/tv.js"></script>
    <script>
      new TradingView.widget({
        autosize: true,
        symbol: ${JSON.stringify(symbol)},
        interval: ${JSON.stringify(interval)},
        timezone: "Etc/UTC",
        theme: "dark",
        style: "1",
        locale: "en",
        backgroundColor: "rgba(23,29,41,1)",
        gridColor: "rgba(42,46,57,0.6)",
        hide_top_toolbar: true,
        hide_legend: false,
        allow_symbol_change: false,
        save_image: false,
        withdateranges: false,
        container_id: "chart"
      });
    </script>
  </body>
</html>`;
}

export default function ChartScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    symbol?: string | string[];
    name?: string | string[];
    exchange?: string | string[];
    type?: string | string[];
  }>();
  const symbol = firstParam(params.symbol);
  const name = firstParam(params.name) || symbol;
  const exchange = firstParam(params.exchange) || 'TradingView';
  const type = firstParam(params.type) || 'Ticker';
  const [chartInterval, setChartInterval] = useState('D');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [price, setPrice] = useState<number | null>(null);
  const [priceLoading, setPriceLoading] = useState(true);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [chartOpenError, setChartOpenError] = useState<string | null>(null);
  const isFavorite = favorites.includes(symbol);
  const exchangeCode = symbol.split(':')[0]?.toUpperCase();
  const embeddedChartUnsupported = exchangeCode === 'KRX' || exchangeCode === 'TSE';

  async function openTradingView() {
    setChartOpenError(null);
    try {
      await Linking.openURL(
        `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`,
      );
    } catch (error) {
      console.error('Could not open this chart in TradingView.', error);
      setChartOpenError('Could not open TradingView. Please try again.');
    }
  }

  useEffect(() => {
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
  }, []);

  useEffect(() => {
    if (!symbol) {
      setPriceLoading(false);
      return;
    }

    let active = true;
    const controller = new AbortController();
    setPrice(null);
    setPriceLoading(true);
    setPriceError(null);

    async function loadPrice() {
      try {
        const latestPrice = await fetchMarketPrice(symbol, controller.signal);
        if (active) {
          setPrice(latestPrice);
          setPriceError(null);
        }
      } catch (error) {
        if (active && !controller.signal.aborted) {
          console.error('Could not load current chart price.', error);
          setPriceError(error instanceof Error ? error.message : 'Price unavailable.');
        }
      } finally {
        if (active) setPriceLoading(false);
      }
    }

    void loadPrice();
    const refresh = setInterval(() => void loadPrice(), 60_000);
    return () => {
      active = false;
      controller.abort();
      clearInterval(refresh);
    };
  }, [symbol]);

  async function toggleFavorite() {
    const next = isFavorite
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

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to dashboard"
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Text style={styles.backText}>‹  Dashboard</Text>
          </Pressable>
          {symbol ? <Text style={styles.headerSymbol}>{symbol}</Text> : null}
        </View>

        {symbol ? (
          <>
            <View style={styles.marketSummary}>
              <View>
                <Text style={styles.heading}>{name}</Text>
                <Text style={styles.exchange}>{exchange} · {type}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isFavorite ? 'Remove from favourites' : 'Add to favourites'}
                onPress={toggleFavorite}
                style={[styles.favoriteButton, isFavorite && styles.favoriteButtonActive]}
              >
                <Text style={[styles.favoriteIcon, isFavorite && styles.favoriteIconActive]}>★</Text>
              </Pressable>
            </View>
            {storageError ? <Text style={styles.errorText}>{storageError}</Text> : null}
            <View style={styles.priceSummary}>
              <Text style={styles.priceLabel}>LAST PRICE</Text>
              <View style={styles.priceLine}>
                {priceLoading && price === null ? (
                  <ActivityIndicator size="small" color="#70d6a6" />
                ) : null}
                {price !== null ? (
                  <Text style={styles.priceValue}>
                    {price.toLocaleString('en-GB', { maximumFractionDigits: 2 })}
                  </Text>
                ) : !priceLoading ? (
                  <Text style={styles.priceUnavailable}>Price unavailable</Text>
                ) : null}
              </View>
              {priceError ? <Text style={styles.priceError}>{priceError}</Text> : null}
            </View>

            {embeddedChartUnsupported ? (
              <View style={styles.chartFallback}>
                <Text style={styles.chartFallbackTitle}>Chart available on TradingView</Text>
                <Text style={styles.chartFallbackText}>
                  Embedded charts are not available for this exchange.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open chart in TradingView"
                  onPress={() => void openTradingView()}
                  style={styles.tradingViewButton}
                >
                  <Text style={styles.tradingViewButtonText}>Open on TradingView ↗</Text>
                </Pressable>
                {chartOpenError ? (
                  <Text style={styles.errorText}>{chartOpenError}</Text>
                ) : null}
              </View>
            ) : (
              <>
                <View style={styles.chartCard}>
                  {Platform.OS === 'web' ? (
                    <iframe
                      title={`${name} trading chart`}
                      srcDoc={chartHtml(symbol, chartInterval)}
                      style={{ width: '100%', height: '100%', border: 0 }}
                    />
                  ) : (
                    <WebView
                      originWhitelist={['*']}
                      source={{ html: chartHtml(symbol, chartInterval) }}
                      style={styles.chart}
                      javaScriptEnabled
                      domStorageEnabled
                      scrollEnabled={false}
                    />
                  )}
                </View>

                <FlatList
                  horizontal
                  data={CHART_INTERVALS}
                  keyExtractor={(item) => item.value}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.intervalList}
                  style={styles.intervalSelector}
                  accessibilityLabel="Candle interval"
                  renderItem={({ item }) => {
                    const isSelected = chartInterval === item.value;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${item.label} candles`}
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => setChartInterval(item.value)}
                        style={[
                          styles.intervalButton,
                          isSelected && styles.intervalButtonActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.intervalText,
                            isSelected && styles.intervalTextActive,
                          ]}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  }}
                />
              </>
            )}
          </>
        ) : (
          <Text style={styles.errorText}>Ticker not found. Return to the dashboard and choose one.</Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#10141d' },
  container: { flex: 1, backgroundColor: '#10141d', paddingHorizontal: 18 },
  header: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: { paddingVertical: 8, paddingRight: 12 },
  backText: { color: '#70d6a6', fontSize: 14, fontWeight: '700' },
  headerSymbol: { color: '#818b9d', fontSize: 12 },
  marketSummary: {
    height: 70,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: { color: '#f7f8fb', fontSize: 23, fontWeight: '800' },
  exchange: { color: '#818b9d', fontSize: 12, marginTop: 5 },
  priceSummary: {
    minHeight: 68,
    justifyContent: 'center',
    paddingVertical: 8,
  },
  priceLabel: { color: '#818b9d', fontSize: 9, fontWeight: '800', letterSpacing: 1.2 },
  priceLine: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  priceValue: { color: '#f7f8fb', fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  priceUnavailable: { color: '#8993a6', fontSize: 13 },
  priceError: { color: '#f27878', fontSize: 9, marginTop: 1 },
  favoriteButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: '#303849',
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoriteButtonActive: { backgroundColor: '#332d20', borderColor: '#f4c95d' },
  favoriteIcon: { color: '#697386', fontSize: 18 },
  favoriteIconActive: { color: '#f4c95d' },
  errorText: { color: '#f27878', fontSize: 12, marginVertical: 8 },
  chartCard: {
    flex: 1,
    minHeight: 300,
    overflow: 'hidden',
    borderRadius: 18,
    backgroundColor: '#171d29',
  },
  chartFallback: {
    flex: 1,
    minHeight: 300,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    borderRadius: 18,
    backgroundColor: '#171d29',
  },
  chartFallbackTitle: { color: '#f7f8fb', fontSize: 18, fontWeight: '800' },
  chartFallbackText: {
    color: '#a5adbb',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 10,
  },
  tradingViewButton: {
    marginTop: 20,
    borderRadius: 12,
    backgroundColor: '#173128',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  tradingViewButtonText: { color: '#70d6a6', fontSize: 14, fontWeight: '700' },
  chart: { flex: 1, backgroundColor: '#171d29' },
  intervalSelector: { flexGrow: 0, flexShrink: 0, marginTop: 10 },
  intervalList: { alignItems: 'center', gap: 8 },
  intervalButton: {
    minWidth: 42,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#303849',
    backgroundColor: '#171d29',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  intervalButtonActive: { borderColor: '#70d6a6', backgroundColor: '#173128' },
  intervalText: { color: '#8993a6', fontSize: 12, fontWeight: '700' },
  intervalTextActive: { color: '#70d6a6' },
});
