import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { SafeAreaView, StyleSheet, Text } from 'react-native';
import MoverCategoryScreen from '../../MoverCategoryScreen';
import { isMarketRegion, isMoverCategory } from '../../marketData';

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default function MoversRoute() {
  const params = useLocalSearchParams<{
    category?: string | string[];
    region?: string | string[];
    excludeUSA?: string | string[];
  }>();
  const category = firstParam(params.category);
  const region = firstParam(params.region);
  const excludeUSA = firstParam(params.excludeUSA) === 'true';
  const scope = useMemo(
    () => isMarketRegion(region) ? { region, excludeUSA } : undefined,
    [excludeUSA, region],
  );
  if (isMoverCategory(category) && scope) {
    return (
      <MoverCategoryScreen
        key={`${category}:${region}:${excludeUSA}`}
        category={category}
        scope={scope}
      />
    );
  }

  return (
    <SafeAreaView style={styles.invalidRoute}>
      <Text style={styles.invalidText}>Mover category not found.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  invalidRoute: {
    flex: 1,
    backgroundColor: '#10141d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  invalidText: { color: '#f27878', fontSize: 14 },
});
