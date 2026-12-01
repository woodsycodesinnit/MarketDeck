import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

const SAMPLE_COMMENTS = [
  { author: 'Alex T. · Demo account', text: 'Keeping an eye on earnings dates before making any moves.' },
  { author: 'Jordan P. · Demo account', text: 'Semiconductors are on my list too. Risk management first.' },
];

export default function DiscussScreen() {
  const router = useRouter();
  const [upvoted, setUpvoted] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to dashboard"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹  Dashboard</Text>
        </Pressable>

        <View style={styles.titleRow}>
          <View style={styles.titleIconWrap}>
            <Text style={styles.titleIcon}>💬</Text>
          </View>
          <View>
            <Text style={styles.eyebrow}>MARKETDECK COMMUNITY</Text>
            <Text style={styles.title}>Discuss</Text>
          </View>
        </View>

        <View style={styles.introCard}>
          <Text style={styles.comingSoon}>COMMUNITY PREVIEW</Text>
          <Text style={styles.introTitle}>Investing is better together.</Text>
          <Text style={styles.introCopy}>
            Share ideas, discuss markets, and learn from other investors.
          </Text>
        </View>

        <View style={styles.postCard}>
          <View style={styles.postHeader}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>M</Text>
            </View>
            <View style={styles.authorInfo}>
              <Text style={styles.authorName}>Morgan L. <Text style={styles.demoAccount}>· Demo account</Text></Text>
              <Text style={styles.postTime}>SAMPLE POST · 2h ago</Text>
            </View>
            <Text style={styles.moreIcon}>•••</Text>
          </View>
          <Text style={styles.postTitle}>What themes are you watching this week?</Text>
          <Text style={styles.postBody}>
            I’m comparing semiconductor growth with steadier dividend names. What are you researching?
          </Text>
          <View style={styles.postActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Upvote sample post"
              accessibilityState={{ selected: upvoted }}
              onPress={() => setUpvoted((current) => !current)}
              style={[styles.actionButton, upvoted && styles.upvotedButton]}
            >
              <Text style={[styles.upvoteIcon, upvoted && styles.upvotedText]}>▲</Text>
              <Text style={[styles.actionText, upvoted && styles.upvotedText]}>
                {24 + Number(upvoted)} upvotes
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={commentsOpen ? 'Hide sample comments' : 'Show sample comments'}
              accessibilityState={{ expanded: commentsOpen }}
              onPress={() => setCommentsOpen((current) => !current)}
              style={styles.actionButton}
            >
              <Text style={styles.commentIcon}>▤</Text>
              <Text style={styles.actionText}>{SAMPLE_COMMENTS.length} comments</Text>
            </Pressable>
          </View>
          {commentsOpen && (
            <View style={styles.comments}>
              {SAMPLE_COMMENTS.map((comment) => (
                <View key={comment.author} style={styles.comment}>
                  <Text style={styles.commentAuthor}>{comment.author}</Text>
                  <Text style={styles.commentText}>{comment.text}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <Text style={styles.disclaimer}>
          Demo content only — upvotes and comments are temporary and are not shared or saved.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#10141d' },
  content: { paddingHorizontal: 20, paddingBottom: 28 },
  backButton: { alignSelf: 'flex-start', paddingVertical: 12, paddingRight: 12 },
  backText: { color: '#70d6a6', fontSize: 14, fontWeight: '700' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, marginBottom: 22 },
  titleIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#292540',
  },
  titleIcon: { fontSize: 25 },
  eyebrow: { color: '#8993a6', fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#f7f8fb', fontSize: 27, fontWeight: '800', marginTop: 3 },
  introCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#3e395b',
    backgroundColor: '#201e31',
    padding: 18,
    marginBottom: 16,
  },
  comingSoon: { color: '#c9a8ff', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  introTitle: { color: '#f7f8fb', fontSize: 20, fontWeight: '800', marginTop: 10 },
  introCopy: { color: '#b3aec4', fontSize: 12, lineHeight: 18, marginTop: 6 },
  postCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#303849',
    backgroundColor: '#171d29',
    padding: 16,
  },
  postHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#29483d',
  },
  avatarText: { color: '#a3e6c6', fontSize: 15, fontWeight: '900' },
  authorInfo: { flex: 1 },
  authorName: { color: '#edf0f7', fontSize: 11, fontWeight: '800' },
  demoAccount: { color: '#8993a6', fontWeight: '500' },
  postTime: { color: '#788398', fontSize: 9, marginTop: 3 },
  moreIcon: { color: '#8993a6', fontSize: 13, letterSpacing: 1 },
  postTitle: { color: '#f7f8fb', fontSize: 15, fontWeight: '800', lineHeight: 21, marginTop: 16 },
  postBody: { color: '#b8c0ce', fontSize: 12, lineHeight: 19, marginTop: 6 },
  postActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#303849',
    marginTop: 15,
    paddingTop: 12,
  },
  actionButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 10,
    backgroundColor: '#202736',
  },
  upvotedButton: { backgroundColor: '#173128' },
  upvoteIcon: { color: '#8993a6', fontSize: 11 },
  commentIcon: { color: '#8993a6', fontSize: 14 },
  actionText: { color: '#aeb7c8', fontSize: 10, fontWeight: '700' },
  upvotedText: { color: '#70d6a6' },
  comments: { gap: 8, marginTop: 12 },
  comment: { borderRadius: 11, backgroundColor: '#202736', padding: 11 },
  commentAuthor: { color: '#aeb7c8', fontSize: 10, fontWeight: '800' },
  commentText: { color: '#8993a6', fontSize: 11, lineHeight: 17, marginTop: 4 },
  disclaimer: { color: '#707b8e', fontSize: 10, lineHeight: 16, marginTop: 12, paddingHorizontal: 2 },
});
