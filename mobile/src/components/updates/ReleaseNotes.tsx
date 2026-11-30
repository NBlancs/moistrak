import React, { useMemo } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme';

import { parseReleaseNotes, type InlineSpan, type NoteBlock } from './releaseNotesMarkdown';

interface ReleaseNotesProps {
  markdown: string;
}

const renderSpans = (spans: InlineSpan[]) =>
  spans.map((span, index) => {
    switch (span.kind) {
      case 'bold':
        return (
          <Text key={index} style={styles.bold}>
            {span.text}
          </Text>
        );
      case 'italic':
        return (
          <Text key={index} style={styles.italic}>
            {span.text}
          </Text>
        );
      case 'code':
        return (
          <Text key={index} style={styles.code}>
            {span.text}
          </Text>
        );
      case 'link':
        return (
          <Text
            key={index}
            style={styles.link}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(span.url).catch(() => undefined)}>
            {span.text}
          </Text>
        );
      default:
        return span.text;
    }
  });

const Block: React.FC<{ block: NoteBlock }> = ({ block }) => {
  switch (block.kind) {
    case 'heading': {
      const textStyle = block.level === 1 ? styles.h1 : block.level === 2 ? styles.h2 : styles.h3;
      return (
        <Text style={textStyle} accessibilityRole="header">
          {renderSpans(block.spans)}
        </Text>
      );
    }
    case 'paragraph':
      return <Text style={styles.paragraph}>{renderSpans(block.spans)}</Text>;
    case 'bullet':
      return (
        <View style={[styles.listRow, { paddingLeft: block.depth * 14 }]}>
          <View style={styles.bulletDot} />
          <Text style={styles.listText}>{renderSpans(block.spans)}</Text>
        </View>
      );
    case 'numbered':
      return (
        <View style={[styles.listRow, { paddingLeft: block.depth * 14 }]}>
          <Text style={styles.listNumber}>{`${block.number}.`}</Text>
          <Text style={styles.listText}>{renderSpans(block.spans)}</Text>
        </View>
      );
    case 'quote':
      return (
        <View style={styles.quote}>
          <Text style={styles.quoteText}>{renderSpans(block.spans)}</Text>
        </View>
      );
    case 'rule':
      return <View style={styles.rule} />;
  }
};

export const ReleaseNotes: React.FC<ReleaseNotesProps> = ({ markdown }) => {
  const blocks = useMemo(() => parseReleaseNotes(markdown), [markdown]);
  if (blocks.length === 0) return null;
  return (
    <View style={styles.root}>
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </View>
  );
};

const MONOSPACE = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: {
    gap: spacing.xs,
  },
  h1: {
    fontFamily: fonts.headingBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.primary,
    marginTop: spacing.xs,
  },
  h2: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.primary,
    marginTop: spacing.xs,
  },
  h3: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
    marginTop: 2,
  },
  paragraph: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
    backgroundColor: colors.accent,
  },
  listNumber: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 19,
    minWidth: 16,
    color: colors.textMuted,
  },
  listText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
  bold: {
    fontFamily: fonts.bodyBold,
    color: colors.text,
  },
  italic: {
    fontStyle: 'italic',
  },
  code: {
    fontFamily: MONOSPACE,
    fontSize: 12,
    backgroundColor: colors.primarySoft,
    color: colors.primary,
  },
  link: {
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  quote: {
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
    paddingLeft: spacing.md,
    marginVertical: 2,
  },
  quoteText: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  rule: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
});
