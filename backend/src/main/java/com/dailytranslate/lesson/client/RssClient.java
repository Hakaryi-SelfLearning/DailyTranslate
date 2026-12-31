package com.dailytranslate.lesson.client;

import com.dailytranslate.lesson.service.VietnameseChunkerService;

import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.common.security.SsrfGuard;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.parser.Parser;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

/**
 * Safe RSS/Atom fetcher protected by SsrfGuard, Redirect.NEVER, strict timeout, and 2MB cap.
 * Uses Jsoup XML parser (no XXE / external entity expansion).
 */
@Component
public class RssClient {
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private final VietnameseChunkerService chunker;
    private final HttpClient http = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public RssClient(VietnameseChunkerService chunker) {
        this.chunker = chunker;
    }

    public List<Map<String, Object>> fetchRssArticles(
            String feedUrl, String sourceName, int limit, Set<String> existingUrls
    ) {
        URI safeFeedUri = SsrfGuard.validatePublicHttpUrl(feedUrl);
        String xml = fetchTextSafely(safeFeedUri);
        Document feedDoc = Jsoup.parse(xml, safeFeedUri.toString(), Parser.xmlParser());

        List<Map<String, Object>> collected = new ArrayList<>();
        for (Element item : feedDoc.select("item, entry")) {
            if (collected.size() >= limit) break;
            String title = textOf(item, "title");
            String link = textOf(item, "link");
            if (link.isEmpty()) {
                Element linkEl = item.selectFirst("link[href]");
                if (linkEl != null) link = linkEl.attr("href");
            }
            if (link.isEmpty() || existingUrls.contains(link)) continue;

            String description = textOf(item, "description, summary, content\\:encoded, content");
            List<String> paragraphs = chunker.cleanHtmlToParagraphs(description);
            if (paragraphs.size() < 2) {
                try {
                    URI artUri = SsrfGuard.validatePublicHttpUrl(link);
                    String pageHtml = fetchTextSafely(artUri);
                    Document htmlDoc = Jsoup.parse(pageHtml);
                    Element mainContent = htmlDoc.selectFirst("article, .fck_detail, .detail-content, .singular-content, main");
                    paragraphs = chunker.cleanHtmlToParagraphs(mainContent != null ? mainContent.html() : htmlDoc.body().html());
                } catch (Exception ignored) {
                    // Fallback to RSS summary
                }
            }
            List<Map<String, Object>> chunks = chunker.chunkParagraphs(paragraphs, true);
            if (chunks.isEmpty()) continue;

            Map<String, Object> ch = chunks.get(0);
            String author = textOf(item, "author, dc\\:creator");
            collected.add(Map.of(
                    "title", title.isEmpty() ? "Bài viết từ " + sourceName : title,
                    "source_name", sourceName,
                    "source_url", link,
                    "author", author.isEmpty() ? sourceName : author,
                    "raw_text", ch.get("text"),
                    "word_count", ch.get("word_count")
            ));
        }
        return collected;
    }

    private String fetchTextSafely(URI uri) {
        try {
            HttpRequest req = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofSeconds(12))
                    .header("User-Agent", "DailyTranslate/1.0 (+personal study)")
                    .GET()
                    .build();
            HttpResponse<byte[]> resp = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() >= 300 && resp.statusCode() < 400) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "URL RSS chuyển hướng (redirect) bị chặn để đảm bảo an toàn SSRF.");
            }
            if (resp.statusCode() >= 400) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "Không thể tải RSS (HTTP " + resp.statusCode() + ").");
            }
            byte[] body = resp.body();
            if (body.length > MAX_BYTES) {
                throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Nội dung RSS vượt quá giới hạn 2MB.");
            }
            return new String(body, StandardCharsets.UTF_8);
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Không thể tải nội dung từ nguồn RSS này.");
        }
    }

    private String textOf(Element parent, String selector) {
        Element el = parent.selectFirst(selector);
        return el == null ? "" : el.text().trim();
    }
}
