import httpx
import feedparser
from bs4 import BeautifulSoup
from typing import Any
from .vietnamese_chunker import clean_html_to_paragraphs, chunk_paragraphs


def _extract_article_body(html: str) -> tuple[list[str], str]:
    """Extract main article paragraphs and author from Vietnamese news HTML."""
    soup = BeautifulSoup(html, "html.parser")
    author = ""
    author_el = soup.select_one(".author_mail, .author, [itemprop='author'], .detail-author")
    if author_el:
        author = author_el.get_text(" ", strip=True)

    article_container = (
        soup.select_one("article.fck_detail")
        or soup.select_one(".detail-content")
        or soup.select_one("#main-detail-body")
        or soup.select_one("article")
        or soup.body
    )
    target_html = str(article_container) if article_container else html
    paragraphs = clean_html_to_paragraphs(target_html)
    return paragraphs, author


async def fetch_rss_articles(
    feed_url: str,
    source_name: str,
    limit: int = 2,
    existing_urls: set[str] | None = None,
) -> list[dict[str, Any]]:
    """
    Fetch RSS entries, skip URLs already in existing_urls, download article HTML
    for personal study, and chunk into ~150-word (130-170) blocks.
    """
    results: list[dict[str, Any]] = []
    seen = existing_urls or set()
    headers = {"User-Agent": "DailyTranslate-PersonalStudy/1.0"}

    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, headers=headers) as client:
        resp = await client.get(feed_url)
        resp.raise_for_status()
        parsed = feedparser.parse(resp.text)

        for entry in parsed.entries:
            if len(results) >= limit:
                break

            title = getattr(entry, "title", "Bài viết chưa có tiêu đề").strip()
            link = getattr(entry, "link", "").strip()
            if link and link in seen:
                continue

            summary = getattr(entry, "summary", "").strip()
            author = getattr(entry, "author", "").strip() or source_name

            paragraphs: list[str] = []
            if link:
                try:
                    art_resp = await client.get(link)
                    if art_resp.status_code == 200:
                        paragraphs, extracted_author = _extract_article_body(art_resp.text)
                        if extracted_author:
                            author = extracted_author
                except Exception:
                    paragraphs = []

            if not paragraphs and summary:
                paragraphs = clean_html_to_paragraphs(summary)

            chunks = chunk_paragraphs(
                paragraphs,
                min_words=130,
                target_max=170,
                hard_max=200,
                tail_max=220,
                allow_short_single=True,
            )
            if not chunks:
                continue

            best_chunk = chunks[0]
            results.append(
                {
                    "title": title,
                    "source_name": source_name,
                    "source_url": link or feed_url,
                    "author": author,
                    "raw_text": best_chunk["text"],
                    "word_count": best_chunk["word_count"],
                    "below_threshold": best_chunk["below_threshold"],
                }
            )
            if link:
                seen.add(link)

    return results
