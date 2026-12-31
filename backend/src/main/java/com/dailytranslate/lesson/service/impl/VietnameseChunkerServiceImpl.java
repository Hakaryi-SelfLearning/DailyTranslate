package com.dailytranslate.lesson.service.impl;

import com.dailytranslate.lesson.service.VietnameseChunkerService;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.select.Elements;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

@Service
public class VietnameseChunkerServiceImpl implements VietnameseChunkerService {
    private static final Pattern WORD_RE = Pattern.compile("[\\p{L}]+(?:-[\\p{L}]+)*");
    private static final Pattern SENT_SPLIT_RE = Pattern.compile("(?<=[.!?…])\\s+");

    public List<String> cleanHtmlToParagraphs(String htmlOrText) {
        if (htmlOrText == null || htmlOrText.isBlank()) return List.of();
        List<String> raw = new ArrayList<>();
        if (htmlOrText.contains("<") && htmlOrText.contains(">")) {
            Document doc = Jsoup.parse(htmlOrText);
            doc.select("script, style, figcaption, aside, nav, footer, header, noscript").remove();
            Elements ps = doc.select("p");
            if (!ps.isEmpty()) {
                for (Element p : ps) {
                    raw.add(p.text());
                }
            } else {
                for (String line : doc.text().split("\\R+")) {
                    raw.add(line);
                }
            }
        } else {
            for (String line : htmlOrText.split("\\R+")) {
                raw.add(line);
            }
        }

        List<String> cleaned = new ArrayList<>();
        for (String p : raw) {
            String norm = p.replaceAll("\\s+", " ").trim();
            if (norm.length() >= 20) {
                cleaned.add(norm);
            }
        }
        return cleaned;
    }

    public int countWords(String text) {
        if (text == null || text.isBlank()) return 0;
        var matcher = WORD_RE.matcher(text);
        int count = 0;
        while (matcher.find()) count++;
        return count;
    }

    public List<Map<String, Object>> chunkParagraphs(List<String> paragraphs, boolean allowShortSingle) {
        int minWords = 130;
        int targetMax = 170;
        int hardMax = 200;
        int tailMax = 220;

        List<String> expanded = new ArrayList<>();
        for (String para : paragraphs) {
            if (countWords(para) > hardMax) {
                String[] sents = SENT_SPLIT_RE.split(para.trim());
                List<String> buf = new ArrayList<>();
                int bufWords = 0;
                for (String s : sents) {
                    int sw = countWords(s);
                    if (!buf.isEmpty() && bufWords + sw > targetMax) {
                        expanded.add(String.join(" ", buf));
                        buf = new ArrayList<>(List.of(s));
                        bufWords = sw;
                    } else {
                        buf.add(s);
                        bufWords += sw;
                    }
                }
                if (!buf.isEmpty()) expanded.add(String.join(" ", buf));
            } else {
                expanded.add(para);
            }
        }

        List<Map<String, Object>> chunks = new ArrayList<>();
        List<String> curr = new ArrayList<>();
        int currWords = 0;

        for (String p : expanded) {
            int pw = countWords(p);
            if (!curr.isEmpty() && currWords + pw > targetMax) {
                chunks.add(Map.of("text", String.join("\n\n", curr), "word_count", currWords));
                curr = new ArrayList<>(List.of(p));
                currWords = pw;
            } else {
                curr.add(p);
                currWords += pw;
                if (currWords >= minWords) {
                    chunks.add(Map.of("text", String.join("\n\n", curr), "word_count", currWords));
                    curr = new ArrayList<>();
                    currWords = 0;
                }
            }
        }

        if (!curr.isEmpty()) {
            String tailText = String.join("\n\n", curr);
            if (!chunks.isEmpty() && currWords < minWords) {
                Map<String, Object> prev = chunks.get(chunks.size() - 1);
                int prevWords = (Integer) prev.get("word_count");
                if (prevWords + currWords <= tailMax) {
                    chunks.set(chunks.size() - 1, Map.of(
                            "text", prev.get("text") + "\n\n" + tailText,
                            "word_count", prevWords + currWords
                    ));
                } else if (allowShortSingle) {
                    chunks.add(Map.of("text", tailText, "word_count", currWords));
                }
            } else if (currWords >= minWords || allowShortSingle) {
                chunks.add(Map.of("text", tailText, "word_count", currWords));
            }
        }
        return chunks;
    }
}
