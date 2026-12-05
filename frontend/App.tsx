import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api';

type Event = {
  id: string;
  title: string;
  description: string | null;
  city: string;
  startsAt: string;
  priceInr: number;
  capacity: number;
};

export default function App() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/events`)
      .then((response) => {
        if (!response.ok) throw new Error(`API returned ${response.status}`);
        return response.json();
      })
      .then((json) => setEvents(json.data ?? []))
      .catch((fetchError: unknown) => {
        console.error(fetchError);
        setError('Could not reach the AfterHours API.');
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="auto" />
      <View style={styles.container}>
        <Text style={styles.eyebrow}>AFTERHOURS</Text>
        <Text style={styles.title}>What do you want to do?</Text>
        <Text style={styles.subtitle}>Discover experiences and people around you.</Text>

        {loading ? (
          <ActivityIndicator />
        ) : error ? (
          <Text>{error}</Text>
        ) : (
          <FlatList
            data={events}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardMeta}>{item.city} · ₹{item.priceInr}</Text>
                {item.description ? <Text style={styles.cardDescription}>{item.description}</Text> : null}
              </View>
            )}
            ListEmptyComponent={<Text>No events yet.</Text>}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  container: { flex: 1, padding: 24 },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 2, marginBottom: 10 },
  title: { fontSize: 32, fontWeight: '800', lineHeight: 38, marginBottom: 8 },
  subtitle: { fontSize: 16, lineHeight: 24, marginBottom: 24 },
  list: { gap: 12, paddingBottom: 24 },
  card: { padding: 18, borderWidth: 1, borderRadius: 16, borderColor: '#ddd' },
  cardTitle: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  cardMeta: { fontSize: 14, marginBottom: 8 },
  cardDescription: { fontSize: 14, lineHeight: 20 },
});
