#!/usr/bin/env python3
"""
Generate assets/jokes.md with 10,000 jokes pulled from open datasets.

Sources:
- https://github.com/taivop/joke-dataset (wocka.json, reddit_jokes.json)

This script avoids external dependencies (uses urllib) and writes a markdown file
with 10,000 unique jokes (or fewer if sources yield less after filtering).
"""

import json
import sys
import re
from urllib.request import urlopen
from urllib.error import URLError, HTTPError

WOCKA_URL = "https://raw.githubusercontent.com/taivop/joke-dataset/master/wocka.json"
REDDIT_URL = "https://raw.githubusercontent.com/taivop/joke-dataset/master/reddit_jokes.json"

OUTPUT_PATH = "assets/jokes.md"
TARGET_COUNT = 10000


def fetch_json(url):
    try:
        with urlopen(url, timeout=30) as resp:
            data = resp.read().decode("utf-8", errors="ignore")
            return json.loads(data)
    except (URLError, HTTPError) as e:
        print(f"Failed to fetch {url}: {e}", file=sys.stderr)
        return []
    except json.JSONDecodeError as e:
        print(f"Failed to parse JSON from {url}: {e}", file=sys.stderr)
        return []


def clean_text(text):
    if not text:
        return ""
    # Normalize whitespace and strip
    text = re.sub(r"\s+", " ", str(text)).strip()
    # Remove leading/trailing quotes for nicer formatting
    text = text.strip("“”\"'")
    return text


def extract_from_wocka(items):
    jokes = []
    for item in items:
        # Wocka entries commonly have "title" and "body" (HTML-like)
        title = clean_text(item.get("title", ""))
        body = clean_text(item.get("body", ""))
        text = body or title
        if text:
            jokes.append(text)
    return jokes


def extract_from_reddit(items):
    jokes = []
    for item in items:
        title = clean_text(item.get("title", ""))
        selftext = clean_text(item.get("selftext", ""))
        # Prefer combined title + body when available
        combined = (title + " " + selftext).strip() if selftext else title
        text = combined or selftext
        if text:
            jokes.append(text)
    return jokes


def dedupe_and_filter(jokes):
    seen = set()
    out = []
    for j in jokes:
        jnorm = j.lower()
        if len(jnorm) < 8:  # too short
            continue
        if jnorm in seen:
            continue
        # Basic profanity filter placeholder (you can expand if desired)
        if any(bad in jnorm for bad in ["[removed]", "[deleted]"]):
            continue
        seen.add(jnorm)
        out.append(j)
    return out


def write_markdown(jokes):
    header = (
        "# 10,000 Jokes\n\n"
        "Aggregated from open datasets (Wocka and Reddit jokes via taivop/joke-dataset).\n\n"
        f"Total jokes: {len(jokes)}\n\n"
        "---\n\n"
    )
    lines = [f"- {j}" for j in jokes]
    content = header + "\n".join(lines) + ("\n" if not lines or not lines[-1].endswith("\n") else "")
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        f.write(content)


def main():
    print("Fetching sources...")
    wocka = fetch_json(WOCKA_URL)
    reddit = fetch_json(REDDIT_URL)

    print(f"Wocka items: {len(wocka)} | Reddit items: {len(reddit)}")

    jokes = []
    jokes.extend(extract_from_wocka(wocka))
    jokes.extend(extract_from_reddit(reddit))

    print(f"Extracted raw jokes: {len(jokes)}")

    jokes = dedupe_and_filter(jokes)
    print(f"After filtering/deduplication: {len(jokes)}")

    if len(jokes) > TARGET_COUNT:
        jokes = jokes[:TARGET_COUNT]

    write_markdown(jokes)
    print(f"Wrote {len(jokes)} jokes to {OUTPUT_PATH}")


if __name__ == "__main__":
    main()