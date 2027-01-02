(() => {
  "use strict";

  const DATA_URL = "./data.md";

  function isSafeUrl(raw) {
    if (!raw || typeof raw !== "string") return false;
    const trimmed = raw.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("//")) return false;
    if (/^#[A-Za-z0-9_-]+$/.test(trimmed)) return true;
    if (trimmed.startsWith("./") || trimmed.startsWith("../") || trimmed.startsWith("/")) {
      return !/[\u0000-\u001f]/.test(trimmed);
    }
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }

  function isExternalUrl(url) {
    return /^https?:\/\//i.test(url.trim());
  }

  function extractYouTubeId(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    try {
      const parsed = new URL(rawUrl.trim());
      const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
      let id = "";
      if (host === "youtu.be") {
        id = parsed.pathname.replace(/^\/+/, "").split("/")[0];
      } else if (host === "youtube.com" || host === "m.youtube.com") {
        if (parsed.pathname === "/watch") {
          id = parsed.searchParams.get("v") || "";
        } else if (parsed.pathname.startsWith("/embed/") || parsed.pathname.startsWith("/shorts/")) {
          id = parsed.pathname.split("/")[2] || "";
        }
      }
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  function isValidUpiId(raw) {
    return typeof raw === "string" && /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(raw.trim());
  }

  function buildUpiPayUrl(upiId, name, note) {
    if (!isValidUpiId(upiId)) return null;
    const params = new URLSearchParams({
      pa: upiId.trim(),
      pn: (name || "Pika Rescue").trim(),
      tn: (note || "Pika Surgery & Treatment").trim(),
      cu: "INR",
    });
    return `upi://pay?${params.toString()}`;
  }

  function bindCopyButton(btn, getText, defaultLabel, copiedLabel) {
    if (!btn) return;
    let resetTimer = null;
    btn.addEventListener("click", async () => {
      const value = typeof getText === "function" ? getText() : getText;
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(value);
          copied = true;
        }
      } catch {
        copied = false;
      }

      if (!copied) {
        const input = document.createElement("textarea");
        input.value = value;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        try {
          copied = document.execCommand("copy");
        } catch {
          copied = false;
        }
        document.body.removeChild(input);
      }

      btn.textContent = copied ? copiedLabel : value;
      btn.classList.toggle("is-copied", copied);
      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        btn.textContent = defaultLabel;
        btn.classList.remove("is-copied");
      }, 2600);
    });
  }

  function createSafeLink(label, href, className) {
    if (!isSafeUrl(href)) {
      return document.createTextNode(label);
    }
    const a = document.createElement("a");
    a.href = href.trim();
    a.textContent = label;
    if (className) a.className = className;
    if (isExternalUrl(href)) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    return a;
  }

  function renderInline(text) {
    const frag = document.createDocumentFragment();
    const tokenRegex = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      if (match[1] !== undefined && match[2] !== undefined) {
        frag.appendChild(createSafeLink(match[1], match[2]));
      } else if (match[3] !== undefined) {
        const strong = document.createElement("strong");
        strong.appendChild(renderInline(match[3]));
        frag.appendChild(strong);
      } else if (match[4] !== undefined) {
        const em = document.createElement("em");
        em.appendChild(renderInline(match[4]));
        frag.appendChild(em);
      } else if (match[5] !== undefined) {
        const code = document.createElement("code");
        code.textContent = match[5];
        frag.appendChild(code);
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    return frag;
  }

  function stripHtmlComments(md) {
    return md.replace(/<!--[\s\S]*?-->/g, "");
  }

  function parseDocument(rawMarkdown) {
    const text = stripHtmlComments(rawMarkdown.replace(/\r\n/g, "\n")).trim();
    const meta = {};
    let body = text;

    if (text.startsWith("---\n")) {
      const endIdx = text.indexOf("\n---", 4);
      if (endIdx !== -1) {
        const fmBlock = text.slice(4, endIdx);
        body = text.slice(endIdx + 4).trim();
        for (const line of fmBlock.split("\n")) {
          const colonIdx = line.indexOf(":");
          if (colonIdx === -1) continue;
          const key = line.slice(0, colonIdx).trim().toLowerCase();
          const val = line.slice(colonIdx + 1).trim();
          if (key) meta[key] = val;
        }
      }
    }

    const sections = {};
    let currentKey = null;
    let buffer = [];

    const flush = () => {
      if (currentKey) {
        sections[currentKey] = buffer.join("\n").trim();
      }
      buffer = [];
    };

    for (const line of body.split("\n")) {
      const h2Match = line.match(/^##\s+(.+?)\s*$/);
      if (h2Match) {
        flush();
        currentKey = h2Match[1].trim().toLowerCase();
      } else {
        buffer.push(line);
      }
    }
    flush();

    return { meta, sections };
  }

  function renderProseInto(container, markdown) {
    container.textContent = "";
    if (!markdown) return;

    const lines = markdown.split("\n");
    let paragraphLines = [];
    let listEl = null;

    const flushParagraph = () => {
      if (!paragraphLines.length) return;
      const p = document.createElement("p");
      p.appendChild(renderInline(paragraphLines.join(" ")));
      container.appendChild(p);
      paragraphLines = [];
    };

    const closeList = () => {
      listEl = null;
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushParagraph();
        closeList();
        continue;
      }

      const imgMatch = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (imgMatch && isSafeUrl(imgMatch[2])) {
        flushParagraph();
        closeList();
        const wrap = document.createElement("div");
        wrap.className = "update-photo";
        const img = document.createElement("img");
        img.src = imgMatch[2].trim();
        img.alt = imgMatch[1].trim() || "Rescue update photo";
        img.loading = "lazy";
        wrap.appendChild(img);
        container.appendChild(wrap);
        continue;
      }

      const bulletMatch = line.match(/^[-*]\s+(.+)$/);
      if (bulletMatch) {
        flushParagraph();
        if (!listEl) {
          listEl = document.createElement("ul");
          container.appendChild(listEl);
        }
        const li = document.createElement("li");
        li.appendChild(renderInline(bulletMatch[1]));
        listEl.appendChild(li);
        continue;
      }

      closeList();
      paragraphLines.push(line);
    }

    flushParagraph();
  }

  function parsePhotos(sectionMd) {
    if (!sectionMd) return [];
    const photos = [];
    for (const rawLine of sectionMd.split("\n")) {
      const line = rawLine.trim();
      const match = line.match(/^[-*]\s+!\[([^\]]*)\]\(([^)\s]+)\)(?:\s*\|\s*(.+))?$/);
      if (match && isSafeUrl(match[2])) {
        const rest = (match[3] || "")
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean);
        let date = "";
        let caption = "";
        let focal = "";

        if (rest.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(rest[0])) {
          date = rest.shift();
        }
        if (rest.length > 1 && /^(top|center|bottom|\d+%)$/.test(rest[rest.length - 1].toLowerCase())) {
          focal = rest.pop().toLowerCase();
        }
        caption = rest.join(" · ") || match[1].trim();

        photos.push({
          kind: "photo",
          date,
          alt: match[1].trim() || "Photo of Pika",
          src: match[2].trim(),
          caption,
          focal,
        });
      }
    }
    return photos;
  }

  function formatShortDate(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
    const [, m, d] = isoDate.split("-");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthName = months[Number(m) - 1] || m;
    return `${monthName} ${Number(d)}`;
  }

  function splitTitleDuration(title) {
    const m = (title || "").match(/^(.*?)\s*\((\d+:\d{2})\)\s*$/);
    if (!m) return { cleanTitle: title || "", duration: "" };
    return { cleanTitle: m[1].trim(), duration: m[2] };
  }

  function parseTreatmentPlan(sectionMd) {
    if (!sectionMd) return [];
    const items = [];
    for (const rawLine of sectionMd.split("\n")) {
      const line = rawLine.trim();
      const match = line.match(/^[-*]\s+\[([ xX~-])\]\s+(.+)$/);
      if (match) {
        const marker = match[1].toLowerCase();
        const state = marker === "x" ? "done" : marker === "~" || marker === "-" ? "active" : "todo";
        items.push({ state, text: match[2].trim() });
      } else if (line.match(/^[-*]\s+(.+)$/)) {
        items.push({ state: "todo", text: line.replace(/^[-*]\s+/, "").trim() });
      }
    }
    return items;
  }

  function parseAmount(raw) {
    if (!raw) return null;
    const cleaned = raw.replace(/[^0-9.-]/g, "");
    if (!cleaned || cleaned === "-" || cleaned === ".") return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }

  function formatCurrency(amount, symbol, currency) {
    if (amount === null || !Number.isFinite(amount)) return "—";
    const locale = (currency || "INR").toUpperCase() === "INR" ? "en-IN" : "en-US";
    const formatted = new Intl.NumberFormat(locale, {
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
    return `${symbol || "₹"}${formatted}`;
  }

  function parseTableRows(sectionMd) {
    if (!sectionMd) return [];
    const rows = [];
    const lines = sectionMd
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("|"));

    if (lines.length < 2) return rows;

    const splitCells = (rowLine) =>
      rowLine
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());

    for (let i = 1; i < lines.length; i++) {
      const cells = splitCells(lines[i]);
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      if (cells.length < 2 || cells.every((c) => !c)) continue;
      rows.push(cells);
    }
    return rows;
  }

  function parseCostsTable(sectionMd) {
    return parseTableRows(sectionMd)
      .filter((cells) => cells.length >= 3 && (cells[0] || cells[1]))
      .map((cells) => {
        const [date = "", description = "", amountRaw = "", linkRaw = ""] = cells;
        return {
          date,
          description,
          amountRaw,
          amount: parseAmount(amountRaw),
          linkRaw,
        };
      });
  }

  function parseVideosTable(sectionMd) {
    return parseTableRows(sectionMd)
      .map((cells) => {
        const [date = "", title = "", notes = "", srcRaw = "", posterRaw = ""] = cells;
        const extractUrl = (val) => {
          const md = val.match(/^\[[^\]]*\]\(([^)\s]+)\)$/);
          return (md ? md[1] : val).trim();
        };
        const src = extractUrl(srcRaw);
        const poster = extractUrl(posterRaw);
        return { date, title, notes, src, poster };
      })
      .filter((v) => v.title && isSafeUrl(v.src));
  }

  function renderCostLinkCell(linkRaw) {
    const trimmed = (linkRaw || "").trim();
    if (!trimmed || trimmed === "-" || trimmed === "—" || /^pending$/i.test(trimmed)) {
      const span = document.createElement("span");
      span.className = "pending-pill";
      span.textContent = trimmed && trimmed !== "-" && trimmed !== "—" ? trimmed : "Pending";
      return span;
    }

    const mdLink = trimmed.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (mdLink) {
      return createSafeLink(`${mdLink[1]} ↗`, mdLink[2], "receipt-link");
    }

    if (isSafeUrl(trimmed)) {
      return createSafeLink("View ↗", trimmed, "receipt-link");
    }

    const span = document.createElement("span");
    span.className = "pending-pill";
    span.textContent = trimmed;
    return span;
  }

  function parseUpdates(sectionMd) {
    if (!sectionMd) return [];
    const updates = [];
    let current = null;

    const flush = () => {
      if (current) {
        current.body = current.lines.join("\n").trim();
        updates.push(current);
      }
      current = null;
    };

    for (const rawLine of sectionMd.split("\n")) {
      const h3Match = rawLine.match(/^###\s+(.+?)\s*$/);
      if (h3Match) {
        flush();
        const heading = h3Match[1].trim();
        const parts = heading.split(/\s+—\s+|\s+-\s+/);
        const date = parts.length > 1 ? parts[0].trim() : "";
        const title = parts.length > 1 ? parts.slice(1).join(" — ").trim() : heading;
        current = { date, title, lines: [] };
      } else if (current) {
        current.lines.push(rawLine);
      }
    }
    flush();

    return updates;
  }

  function setupLightbox() {
    const dialog = document.getElementById("lightbox");
    const imgEl = document.getElementById("lightbox-img");
    const videoEl = document.getElementById("lightbox-video");
    const captionEl = document.getElementById("lightbox-caption");
    const counterEl = document.getElementById("lightbox-counter");
    const prevBtn = document.getElementById("lightbox-prev");
    const nextBtn = document.getElementById("lightbox-next");
    const closeBtn = document.getElementById("lightbox-close");

    if (!dialog || !imgEl || !captionEl || !closeBtn) {
      return () => {};
    }

    let activeItems = [];
    let activeIndex = 0;

    const resetMedia = () => {
      imgEl.hidden = true;
      imgEl.removeAttribute("src");
      if (videoEl) {
        videoEl.pause();
        videoEl.hidden = true;
        videoEl.removeAttribute("src");
        videoEl.removeAttribute("poster");
        videoEl.load();
      }
    };

    const showItem = (index) => {
      if (!activeItems.length) return;
      activeIndex = Math.max(0, Math.min(index, activeItems.length - 1));
      const item = activeItems[activeIndex];
      if (!item || !isSafeUrl(item.src)) return;

      resetMedia();

      if (item.kind === "video" && videoEl) {
        if (item.poster && isSafeUrl(item.poster)) {
          videoEl.poster = item.poster;
        }
        videoEl.src = item.src;
        videoEl.hidden = false;
        videoEl.play().catch(() => {});
      } else {
        imgEl.src = item.src;
        imgEl.alt = item.alt || item.caption || "Photo of Pika";
        imgEl.hidden = false;
      }

      const dateLabel = item.date ? `${formatShortDate(item.date)} · ` : "";
      captionEl.textContent = `${dateLabel}${item.caption || item.alt || ""}`;
      if (counterEl) {
        counterEl.textContent =
          activeItems.length > 1
            ? `${activeIndex + 1} / ${activeItems.length}${item.date ? ` · ${formatShortDate(item.date)}` : ""}`
            : item.date
              ? formatShortDate(item.date)
              : "";
      }
      if (prevBtn) prevBtn.disabled = activeIndex <= 0;
      if (nextBtn) nextBtn.disabled = activeIndex >= activeItems.length - 1;
    };

    const close = () => {
      if (dialog.open) dialog.close();
      resetMedia();
    };

    closeBtn.addEventListener("click", close);
    if (prevBtn) prevBtn.addEventListener("click", () => showItem(activeIndex - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => showItem(activeIndex + 1));

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
    dialog.addEventListener("close", resetMedia);
    dialog.addEventListener("keydown", (event) => {
      if (!dialog.open || activeItems.length < 2) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        showItem(activeIndex - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        showItem(activeIndex + 1);
      }
    });

    return (items, startIndex = 0) => {
      const list = Array.isArray(items) ? items : [items];
      if (!list.length) return;
      activeItems = list;
      showItem(startIndex);
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else if (list[startIndex] && isSafeUrl(list[startIndex].src)) {
        window.open(list[startIndex].src, "_blank", "noopener,noreferrer");
      }
    };
  }

  function setupQrDialog(meta) {
    const dialog = document.getElementById("qr-dialog");
    const imgEl = document.getElementById("qr-dialog-img");
    const nameEl = document.getElementById("qr-dialog-name");
    const upiEl = document.getElementById("qr-dialog-upi");
    const copyBtn = document.getElementById("qr-dialog-copy");
    const appLink = document.getElementById("qr-dialog-app");
    const closeBtn = document.getElementById("qr-dialog-close");

    if (!dialog || !imgEl || !upiEl || !closeBtn) return () => {};
    const upiId = isValidUpiId(meta.upi_id) ? meta.upi_id.trim() : "";
    const qrSrc = meta.upi_qr && isSafeUrl(meta.upi_qr) ? meta.upi_qr.trim() : "";
    if (!upiId || !qrSrc) return () => {};

    imgEl.src = qrSrc;
    imgEl.alt = `UPI QR code for ${upiId}`;
    if (nameEl) {
      nameEl.textContent = meta.upi_name ? `Payee: ${meta.upi_name}` : "";
    }
    upiEl.textContent = upiId;
    bindCopyButton(copyBtn, upiId, "Copy UPI ID", "Copied ✓");

    const upiPayUrl = buildUpiPayUrl(upiId, meta.upi_name, "Pika Surgery & Treatment");
    if (appLink && upiPayUrl) {
      appLink.href = upiPayUrl;
      appLink.hidden = false;
    }

    const close = () => {
      if (dialog.open) dialog.close();
    };
    closeBtn.addEventListener("click", close);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });

    return () => {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        const helpEl = document.getElementById("help");
        if (helpEl) helpEl.scrollIntoView({ behavior: "smooth" });
      }
    };
  }

  function setupCopyLink() {
    const btn = document.getElementById("copy-link-btn");
    bindCopyButton(
      btn,
      () => window.location.href.split("#")[0],
      "Copy portal link",
      "Link copied!"
    );
  }

  function renderApp(doc) {
    const { meta, sections } = doc;
    const symbol = meta.currency_symbol || "₹";
    const currency = meta.currency || "INR";

    if (meta.title) {
      document.title = `${meta.title} — Community Treatment Portal`;
      const topbarTitle = document.getElementById("topbar-title");
      if (topbarTitle) topbarTitle.textContent = meta.title;
    }

    const nameEl = document.getElementById("cat-name");
    if (nameEl && meta.name) nameEl.textContent = meta.name;

    const subtitleEl = document.getElementById("cat-subtitle");
    if (subtitleEl && meta.subtitle) subtitleEl.textContent = meta.subtitle;

    const statusPill = document.getElementById("status-pill");
    const statusText = document.getElementById("status-text");
    const topbarDot = document.getElementById("topbar-dot");
    const tone = (meta.status_tone || "urgent").toLowerCase();
    if (statusPill) statusPill.dataset.tone = tone;
    if (topbarDot) topbarDot.dataset.tone = tone;
    if (statusText) statusText.textContent = meta.status || "Ongoing Care";

    const updatedMeta = document.getElementById("updated-meta");
    if (updatedMeta && meta.last_updated) {
      updatedMeta.textContent = `Updated ${meta.last_updated}`;
    }

    // Parse costs & community contributions first so totals can show in the quick-facts grid too
    const costRows = parseCostsTable(sections["costs & invoices"] || sections["costs"]);
    const totalAmount = costRows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
    const totalFormatted = formatCurrency(totalAmount, symbol, currency);

    const contributionRows = parseCostsTable(
      sections["community contributions"] || sections["contributions"]
    );
    const contributionsTotal = contributionRows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
    const contributionsFormatted = formatCurrency(contributionsTotal, symbol, currency);

    // Quick facts
    const factsGrid = document.getElementById("facts-grid");
    if (factsGrid) {
      factsGrid.textContent = "";
      const facts = [
        { label: "Hospital", value: meta.hospital || "Not specified" },
        {
          label: meta.boarding_label || "Boarding Paid Until",
          value: meta.boarding_until || "Ongoing",
        },
        { label: "Paid to Clinics", value: totalFormatted, tabular: true },
      ];

      if (contributionRows.length > 0 && contributionsTotal > 0) {
        facts.push({
          label: "Community Support",
          value: contributionsFormatted,
          tabular: true,
        });
      } else if (meta.raised) {
        const raisedNum = parseAmount(meta.raised);
        if (raisedNum !== null) {
          facts.push({
            label: "Community Support",
            value: formatCurrency(raisedNum, symbol, currency),
            tabular: true,
          });
        }
      }

      for (const fact of facts) {
        const box = document.createElement("div");
        box.className = "fact-box";
        const label = document.createElement("span");
        label.className = "fact-label";
        label.textContent = fact.label;
        const val = document.createElement("span");
        val.className = fact.tabular ? "fact-value tabular" : "fact-value";
        val.textContent = fact.value;
        box.append(label, val);
        factsGrid.appendChild(box);
      }
    }

    // UPI QR dialog & topnav CTA
    const openQrDialog = setupQrDialog(meta);
    const validUpiId = isValidUpiId(meta.upi_id) ? meta.upi_id.trim() : "";
    const navDonate = document.getElementById("nav-donate");
    if (navDonate && validUpiId) {
      navDonate.hidden = false;
    }

    // High-visibility Surgeon's Post-Surgery Management Card
    const postopCard = document.getElementById("postop-summary");
    const navPostop = document.getElementById("nav-postop");
    if (postopCard) {
      postopCard.textContent = "";
      if (meta.postop_title) {
        postopCard.hidden = false;
        if (navPostop) navPostop.hidden = false;

        const topRow = document.createElement("div");
        topRow.className = "postop-top";

        const eyebrow = document.createElement("span");
        eyebrow.className = "postop-eyebrow";
        eyebrow.textContent = meta.postop_eyebrow || "Surgeon's Post-Op Management Plan";
        topRow.appendChild(eyebrow);

        if (meta.postop_badge) {
          const badge = document.createElement("span");
          badge.className = "postop-badge";
          const dot = document.createElement("span");
          dot.className = "postop-badge-dot";
          dot.setAttribute("aria-hidden", "true");
          badge.append(dot, document.createTextNode(meta.postop_badge));
          topRow.appendChild(badge);
        }
        postopCard.appendChild(topRow);

        const titleEl = document.createElement("h2");
        titleEl.className = "postop-title";
        titleEl.textContent = meta.postop_title;
        postopCard.appendChild(titleEl);

        if (meta.postop_lead) {
          const leadEl = document.createElement("p");
          leadEl.className = "postop-lead";
          leadEl.appendChild(renderInline(meta.postop_lead));
          postopCard.appendChild(leadEl);
        }

        const postopItems = [];
        for (let i = 1; i <= 6; i += 1) {
          const rawItem = meta[`postop_item_${i}`];
          if (!rawItem) continue;
          const sepIdx = rawItem.indexOf("|");
          if (sepIdx === -1) {
            postopItems.push({ label: "", detail: rawItem.trim() });
          } else {
            postopItems.push({
              label: rawItem.slice(0, sepIdx).trim(),
              detail: rawItem.slice(sepIdx + 1).trim(),
            });
          }
        }

        if (postopItems.length > 0) {
          const grid = document.createElement("div");
          grid.className = "postop-grid";
          for (const item of postopItems) {
            const tile = document.createElement("div");
            tile.className = "postop-item";
            if (item.label) {
              const lbl = document.createElement("span");
              lbl.className = "postop-item-label";
              lbl.textContent = item.label;
              tile.appendChild(lbl);
            }
            const detail = document.createElement("p");
            detail.className = "postop-item-detail";
            detail.appendChild(renderInline(item.detail));
            tile.appendChild(detail);
            grid.appendChild(tile);
          }
          postopCard.appendChild(grid);
        }

        const hasPdf = meta.postop_pdf && isSafeUrl(meta.postop_pdf);
        const hasSecondary = meta.postop_secondary_href && isSafeUrl(meta.postop_secondary_href);
        if (hasPdf || hasSecondary) {
          const actions = document.createElement("div");
          actions.className = "postop-actions";
          if (hasPdf) {
            const pdfLink = createSafeLink(
              meta.postop_pdf_label || "Read Surgeon's Summary PDF ↗",
              meta.postop_pdf,
              "btn-postop-primary"
            );
            if (pdfLink.tagName === "A") {
              pdfLink.target = "_blank";
              pdfLink.rel = "noopener noreferrer";
            }
            actions.appendChild(pdfLink);
          }
          if (hasSecondary) {
            actions.appendChild(
              createSafeLink(
                meta.postop_secondary_label || "Foster & Home Care Details ↓",
                meta.postop_secondary_href,
                "btn-postop-ghost"
              )
            );
          }
          actions.appendChild(
            createSafeLink("All Medical Reports ↓", "#reports", "btn-postop-link")
          );
          postopCard.appendChild(actions);
        }
      } else {
        postopCard.hidden = true;
        if (navPostop) navPostop.hidden = true;
      }
    }

    // High-contrast Surgery Funding Milestone Card
    const fundingCard = document.getElementById("funding-card");
    const remainingClinicDue = parseAmount(meta.funding_goal_extra) || 0;
    const totalFundingGoal = totalAmount + remainingClinicDue;
    if (fundingCard) {
      fundingCard.textContent = "";
      if (remainingClinicDue > 0 && totalFundingGoal > 0) {
        fundingCard.hidden = false;
        const shortfall = Math.max(0, totalFundingGoal - contributionsTotal);
        const pct = Math.min(100, Math.round((contributionsTotal / totalFundingGoal) * 100));

        const topRow = document.createElement("div");
        topRow.className = "funding-top";

        const eyebrow = document.createElement("span");
        eyebrow.className = "funding-eyebrow";
        eyebrow.textContent = "Surgery & Care Funding Milestone";
        topRow.appendChild(eyebrow);

        const deadlineParts = [];
        if (meta.surgery_date) deadlineParts.push(`Surgery ${meta.surgery_date}`);
        if (meta.funding_deadline) deadlineParts.push(`Clear by ${meta.funding_deadline}`);
        if (deadlineParts.length) {
          const badge = document.createElement("span");
          badge.className = "funding-deadline";
          const dot = document.createElement("span");
          dot.className = "funding-deadline-dot";
          dot.setAttribute("aria-hidden", "true");
          badge.append(dot, document.createTextNode(deadlineParts.join(" · ")));
          topRow.appendChild(badge);
        }

        const headlineRow = document.createElement("div");
        headlineRow.className = "funding-headline-row";

        const shortfallEl = document.createElement("p");
        shortfallEl.className = "funding-shortfall";
        if (shortfall > 0) {
          shortfallEl.textContent = formatCurrency(shortfall, symbol, currency);
          const sub = document.createElement("span");
          sub.className = "funding-shortfall-sub";
          sub.textContent = meta.funding_shortfall_sub || "remaining on revised care estimate";
          shortfallEl.appendChild(sub);
        } else {
          shortfallEl.textContent = meta.funding_covered_title || "Current estimate covered";
          const sub = document.createElement("span");
          sub.className = "funding-shortfall-sub";
          sub.textContent =
            meta.funding_covered_sub ||
            "Current projection covered · post-op meds/physio may still vary";
          shortfallEl.appendChild(sub);
        }

        const pctPill = document.createElement("span");
        pctPill.className = "funding-pct-pill";
        pctPill.textContent = shortfall > 0 ? `${pct}% of est.` : "100% of est.";
        headlineRow.append(shortfallEl, pctPill);

        const barWrap = document.createElement("div");
        barWrap.className = "funding-bar-wrap";

        const track = document.createElement("div");
        track.className = "funding-bar-track";
        track.setAttribute("role", "progressbar");
        track.setAttribute("aria-label", "Surgery funding progress");
        track.setAttribute("aria-valuemin", "0");
        track.setAttribute("aria-valuemax", "100");
        track.setAttribute("aria-valuenow", String(pct));

        const fill = document.createElement("div");
        fill.className = "funding-bar-fill";
        fill.style.width = `${pct}%`;
        track.appendChild(fill);

        const barCap = document.createElement("p");
        barCap.className = "funding-bar-caption";
        const leftSpan = document.createElement("span");
        const raisedStrong = document.createElement("strong");
        raisedStrong.textContent = contributionsFormatted;
        leftSpan.append(
          raisedStrong,
          document.createTextNode(
            ` raised (${contributionRows.length} ${contributionRows.length === 1 ? "contribution" : "contributions"})`
          )
        );
        const rightSpan = document.createElement("span");
        const goalStrong = document.createElement("strong");
        goalStrong.textContent = formatCurrency(totalFundingGoal, symbol, currency);
        rightSpan.append(document.createTextNode("Current estimate: "), goalStrong);
        barCap.append(leftSpan, rightSpan);

        barWrap.append(track, barCap);

        const statsRow = document.createElement("div");
        statsRow.className = "funding-stats";

        const statDefs = [
          {
            label: "Community Raised",
            val: contributionsFormatted,
            cls: "is-raised",
            sub: `${contributionRows.length} verified receipts`,
          },
          {
            label: "Paid to Clinics",
            val: totalFormatted,
            cls: "",
            sub: "Vetic + Dr Paws advances",
          },
          {
            label: "Est. Due to Dr Paws",
            val: formatCurrency(remainingClinicDue, symbol, currency),
            cls: "is-due",
            sub:
              meta.funding_due_sub ||
              (meta.funding_deadline
                ? `Est. balance · by ${meta.funding_deadline}`
                : "Current estimate"),
          },
        ];

        for (const s of statDefs) {
          const cell = document.createElement("div");
          cell.className = "funding-stat";
          const l = document.createElement("span");
          l.className = "funding-stat-label";
          l.textContent = s.label;
          const v = document.createElement("span");
          v.className = s.cls ? `funding-stat-val ${s.cls}` : "funding-stat-val";
          v.textContent = s.val;
          const sub = document.createElement("span");
          sub.className = "funding-stat-sub";
          sub.textContent = s.sub;
          cell.append(l, v, sub);
          statsRow.appendChild(cell);
        }

        fundingCard.append(topRow, headlineRow, barWrap, statsRow);

        if (meta.funding_note) {
          const noteEl = document.createElement("p");
          noteEl.className = "funding-note";
          noteEl.appendChild(renderInline(meta.funding_note));
          fundingCard.appendChild(noteEl);
        }

        const actions = document.createElement("div");
        actions.className = "funding-actions";

        if (validUpiId) {
          const copyUpiBtn = document.createElement("button");
          copyUpiBtn.type = "button";
          copyUpiBtn.className = "btn-funding-primary";
          const labelDefault = `Copy UPI · ${validUpiId}`;
          copyUpiBtn.textContent = labelDefault;
          bindCopyButton(copyUpiBtn, validUpiId, labelDefault, `Copied ${validUpiId} ✓`);
          actions.appendChild(copyUpiBtn);

          if (meta.upi_qr && isSafeUrl(meta.upi_qr)) {
            const qrBtn = document.createElement("button");
            qrBtn.type = "button";
            qrBtn.className = "btn-funding-ghost";
            qrBtn.textContent = "Scan UPI QR";
            qrBtn.addEventListener("click", openQrDialog);
            actions.appendChild(qrBtn);
          }
        }

        if (meta.featured_video_url && extractYouTubeId(meta.featured_video_url)) {
          const watchLink = document.createElement("a");
          watchLink.className = "btn-funding-link";
          watchLink.href = "#explainer";
          watchLink.textContent = "Watch surgeon's explanation ↓";
          actions.appendChild(watchLink);
        }

        if (actions.childNodes.length) {
          fundingCard.appendChild(actions);
        }
      } else {
        fundingCard.hidden = true;
      }
    }

    // Parse videos early so Hero Media Carousel can showcase newest-first photos + clinic clips
    const videos = parseVideosTable(sections["videos"] || sections["video gallery"]);

    // Hero Media Carousel (newest-first photos & clinic videos)
    const openLightbox = setupLightbox();
    const photos = parsePhotos(sections["photos"]);
    const videoGalleryItems = videos.map((clip) => {
      const { cleanTitle, duration } = splitTitleDuration(clip.title);
      return {
        kind: "video",
        date: clip.date,
        src: clip.src,
        poster: clip.poster,
        alt: cleanTitle,
        caption: clip.notes ? `${cleanTitle} — ${clip.notes}` : cleanTitle,
        shortCaption: cleanTitle,
        duration,
      };
    });

    const mergedMedia = [
      ...videoGalleryItems.map((item, idx) => ({ ...item, _rank: idx })),
      ...photos.map((item, idx) => ({ ...item, shortCaption: item.caption, _rank: 1000 + idx })),
    ].sort((a, b) => {
      const dateCmp = (b.date || "").localeCompare(a.date || "");
      if (dateCmp !== 0) return dateCmp;
      return a._rank - b._rank;
    });

    const heroGallery = document.getElementById("hero-gallery");
    const photoStrip = document.getElementById("photo-strip");
    const carouselRange = document.getElementById("carousel-range");
    const carouselPrev = document.getElementById("carousel-prev");
    const carouselNext = document.getElementById("carousel-next");

    if (photoStrip) {
      photoStrip.textContent = "";
      if (mergedMedia.length > 0) {
        if (heroGallery) heroGallery.hidden = false;
        const newestDate = mergedMedia.find((m) => m.date)?.date || "";
        const oldestDate = [...mergedMedia].reverse().find((m) => m.date)?.date || "";
        if (carouselRange) {
          const rangeText =
            newestDate && oldestDate && newestDate !== oldestDate
              ? `${formatShortDate(newestDate)} → ${formatShortDate(oldestDate)} · `
              : newestDate
                ? `${formatShortDate(newestDate)} · `
                : "";
          carouselRange.textContent = `${rangeText}${mergedMedia.length} items`;
        }

        mergedMedia.forEach((item, index) => {
          const figure = document.createElement("figure");
          figure.className = "photo-card";

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "photo-btn";
          const actionVerb = item.kind === "video" ? "Play clinic clip" : "Enlarge photo";
          btn.setAttribute("aria-label", `${actionVerb}: ${item.shortCaption || item.alt}`);
          btn.addEventListener("click", () => openLightbox(mergedMedia, index));

          const thumbWrap = document.createElement("div");
          thumbWrap.className = "photo-thumb-wrap";
          const img = document.createElement("img");
          const thumbSrc = item.kind === "video" && item.poster && isSafeUrl(item.poster) ? item.poster : item.src;
          const applyFocalPoint = () => {
            if (item.focal === "bottom") {
              img.style.objectPosition = "center 84%";
            } else if (item.focal === "top") {
              img.style.objectPosition = "center 18%";
            } else if (item.focal && /^\d+%$/.test(item.focal)) {
              img.style.objectPosition = `center ${item.focal}`;
            } else if (img.naturalHeight > img.naturalWidth * 1.2) {
              img.style.objectPosition = "center 34%";
            }
          };
          img.addEventListener("load", applyFocalPoint);
          img.src = thumbSrc;
          img.alt = item.alt;
          img.loading = index < 4 ? "eager" : "lazy";
          if (img.complete && img.naturalWidth > 0) applyFocalPoint();
          thumbWrap.appendChild(img);

          if (item.date) {
            const badge = document.createElement("span");
            badge.className =
              item.date === newestDate ? "media-date-badge is-latest" : "media-date-badge";
            badge.textContent = formatShortDate(item.date);
            thumbWrap.appendChild(badge);
          }

          if (item.kind === "video") {
            const playBadge = document.createElement("span");
            playBadge.className = "media-play-badge";
            playBadge.setAttribute("aria-hidden", "true");
            playBadge.textContent = "▶";
            thumbWrap.appendChild(playBadge);

            if (item.duration) {
              const dur = document.createElement("span");
              dur.className = "media-duration-badge";
              dur.textContent = item.duration;
              thumbWrap.appendChild(dur);
            }
          }

          const cap = document.createElement("figcaption");
          cap.className = "photo-caption";
          cap.textContent = item.shortCaption || item.caption || item.alt;

          btn.append(thumbWrap, cap);
          figure.appendChild(btn);
          photoStrip.appendChild(figure);
        });

        const updateCarouselButtons = () => {
          const maxScroll = photoStrip.scrollWidth - photoStrip.clientWidth;
          if (carouselPrev) carouselPrev.disabled = photoStrip.scrollLeft <= 4;
          if (carouselNext) carouselNext.disabled = photoStrip.scrollLeft >= maxScroll - 4;
        };

        const scrollStep = (dir) => {
          const step = Math.max(240, Math.round(photoStrip.clientWidth * 0.92));
          photoStrip.scrollBy({ left: dir * step, behavior: "smooth" });
        };

        if (carouselPrev) carouselPrev.addEventListener("click", () => scrollStep(-1));
        if (carouselNext) carouselNext.addEventListener("click", () => scrollStep(1));
        photoStrip.addEventListener("scroll", updateCarouselButtons, { passive: true });
        window.addEventListener("resize", updateCarouselButtons);
        requestAnimationFrame(updateCarouselButtons);
      } else if (heroGallery) {
        heroGallery.hidden = true;
      }
    }

    // Current Status
    const statusContent = document.getElementById("status-content");
    if (statusContent) {
      renderProseInto(statusContent, sections["current status"]);
    }

    // Orthopedic Surgeon Explainer (directly below hero photo strip) & Clinic Video Gallery
    const featuredYtId = extractYouTubeId(meta.featured_video_url);
    const explainerSection = document.getElementById("explainer");
    const featuredWrap = document.getElementById("featured-video-wrap");
    const videosSection = document.getElementById("videos");
    const videoGrid = document.getElementById("video-grid");
    const videosCount = document.getElementById("videos-count");
    const heroMediaBar = document.getElementById("hero-media-bar");
    const videosJumpLink = document.getElementById("videos-jump-link");

    if (featuredWrap) {
      featuredWrap.textContent = "";
      if (featuredYtId) {
        if (explainerSection) explainerSection.hidden = false;
        featuredWrap.hidden = false;
        const card = document.createElement("article");
        card.className = "featured-video-card";

        const head = document.createElement("div");
        head.className = "featured-video-head";
        const eye = document.createElement("span");
        eye.className = "featured-video-eyebrow";
        eye.textContent = "Orthopedic Surgeon Explainer";
        const ext = createSafeLink(
          "Watch on YouTube ↗",
          meta.featured_video_url,
          "featured-video-ext"
        );
        head.append(eye, ext);

        const frame = document.createElement("div");
        frame.className = "featured-video-frame";
        const iframe = document.createElement("iframe");
        iframe.src = `https://www.youtube-nocookie.com/embed/${featuredYtId}`;
        iframe.title = meta.featured_video_title || "Surgeon explanation video";
        iframe.loading = "lazy";
        iframe.allow =
          "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        iframe.allowFullscreen = true;
        frame.appendChild(iframe);

        const metaBox = document.createElement("div");
        metaBox.className = "featured-video-meta";
        const titleEl = document.createElement("p");
        titleEl.className = "featured-video-title";
        titleEl.textContent = meta.featured_video_title || "Orthopedic Surgeon Explanation";
        metaBox.appendChild(titleEl);

        if (meta.featured_video_notes) {
          const notesEl = document.createElement("p");
          notesEl.className = "featured-video-notes";
          notesEl.appendChild(renderInline(meta.featured_video_notes));
          metaBox.appendChild(notesEl);
        }

        card.append(head, frame, metaBox);
        featuredWrap.appendChild(card);
      } else {
        if (explainerSection) explainerSection.hidden = true;
        featuredWrap.hidden = true;
      }
    }

    if (videosSection && videoGrid) {
      videoGrid.textContent = "";
      if (videos.length > 0) {
        videosSection.hidden = false;
        if (heroMediaBar) heroMediaBar.hidden = false;
        if (videosJumpLink) {
          videosJumpLink.textContent = `Watch ${videos.length} rescue & clinic ${videos.length === 1 ? "clip" : "clips"} ↓`;
        }
        if (videosCount) {
          videosCount.textContent = `${videos.length} ${videos.length === 1 ? "clip" : "clips"}`;
        }

        const videoElements = [];
        for (const clip of videos) {
          const card = document.createElement("figure");
          card.className = "video-card";

          const frame = document.createElement("div");
          frame.className = "video-frame";

          const videoEl = document.createElement("video");
          videoEl.controls = true;
          videoEl.playsInline = true;
          videoEl.preload = "metadata";
          videoEl.setAttribute("aria-label", clip.title);
          if (clip.poster && isSafeUrl(clip.poster)) {
            videoEl.poster = clip.poster;
          }

          const sourceEl = document.createElement("source");
          sourceEl.src = clip.src;
          sourceEl.type = "video/mp4";
          videoEl.appendChild(sourceEl);

          videoEl.addEventListener("play", () => {
            for (const other of videoElements) {
              if (other !== videoEl && !other.paused) {
                other.pause();
              }
            }
          });
          videoElements.push(videoEl);

          frame.appendChild(videoEl);

          const metaBox = document.createElement("figcaption");
          metaBox.className = "video-meta";

          const titleEl = document.createElement("p");
          titleEl.className = "video-title";
          titleEl.textContent = clip.title;
          metaBox.appendChild(titleEl);

          if (clip.notes) {
            const notesEl = document.createElement("p");
            notesEl.className = "video-notes";
            notesEl.appendChild(renderInline(clip.notes));
            metaBox.appendChild(notesEl);
          }

          if (clip.date) {
            const dateEl = document.createElement("span");
            dateEl.className = "video-date";
            dateEl.textContent = clip.date;
            metaBox.appendChild(dateEl);
          }

          card.append(frame, metaBox);
          videoGrid.appendChild(card);
        }
      } else {
        videosSection.hidden = true;
        if (heroMediaBar) heroMediaBar.hidden = true;
      }
    }

    // Treatment Plan
    const planItems = parseTreatmentPlan(sections["treatment plan"]);
    const planList = document.getElementById("treatment-list");
    const planSummary = document.getElementById("treatment-summary");
    if (planList) {
      planList.textContent = "";
      const labels = { done: "Done", active: "In progress", todo: "Upcoming" };
      let doneCount = 0;
      let activeCount = 0;

      for (const item of planItems) {
        if (item.state === "done") doneCount++;
        if (item.state === "active") activeCount++;

        const li = document.createElement("li");
        li.className = "plan-item";

        const badge = document.createElement("span");
        badge.className = "plan-badge";
        badge.dataset.state = item.state;
        badge.textContent = labels[item.state];

        const body = document.createElement("div");
        body.className = "plan-body";
        body.appendChild(renderInline(item.text));

        li.append(badge, body);
        planList.appendChild(li);
      }

      if (planSummary && planItems.length) {
        const todoCount = planItems.length - doneCount - activeCount;
        const parts = [];
        if (doneCount) parts.push(`${doneCount} done`);
        if (activeCount) parts.push(`${activeCount} active`);
        if (todoCount) parts.push(`${todoCount} upcoming`);
        planSummary.textContent = parts.join(" · ");
      }
    }

    // Medical Reports (shown automatically once rows are added in data.md)
    const reportRows = parseCostsTable(
      sections["medical reports"] || sections["medical reports & x-rays"] || sections["reports"]
    );
    const reportsSection = document.getElementById("reports");
    const reportsNavLink = document.getElementById("nav-reports");
    const reportsList = document.getElementById("reports-list");
    const reportsCount = document.getElementById("reports-count");
    if (reportsSection && reportsList) {
      reportsList.textContent = "";
      if (reportRows.length > 0) {
        reportsSection.hidden = false;
        if (reportsNavLink) reportsNavLink.hidden = false;
        if (reportsCount) {
          reportsCount.textContent = `${reportRows.length} ${reportRows.length === 1 ? "file" : "files"}`;
        }
        for (const row of reportRows) {
          const li = document.createElement("li");
          li.className = "report-item";

          const main = document.createElement("div");
          main.className = "report-main";

          const head = document.createElement("div");
          if (row.date) {
            const dateEl = document.createElement("span");
            dateEl.className = "report-date";
            dateEl.textContent = row.date;
            head.appendChild(dateEl);
          }
          const titleEl = document.createElement("span");
          titleEl.className = "report-title";
          titleEl.appendChild(renderInline(row.description));
          head.appendChild(titleEl);
          main.appendChild(head);

          if (row.amountRaw && row.amountRaw !== "-" && row.amountRaw !== "—") {
            const notesEl = document.createElement("p");
            notesEl.className = "report-notes";
            notesEl.appendChild(renderInline(row.amountRaw));
            main.appendChild(notesEl);
          }

          const actionWrap = document.createElement("div");
          actionWrap.appendChild(renderCostLinkCell(row.linkRaw));

          li.append(main, actionWrap);
          reportsList.appendChild(li);
        }
      } else {
        reportsSection.hidden = true;
        if (reportsNavLink) reportsNavLink.hidden = true;
      }
    }

    // Costs & Invoices table
    const costsBadge = document.getElementById("costs-total-badge");
    if (costsBadge) {
      costsBadge.textContent = `${totalFormatted} total`;
    }

    const tbody = document.getElementById("costs-tbody");
    const tfoot = document.getElementById("costs-tfoot");
    if (tbody && tfoot) {
      tbody.textContent = "";
      tfoot.textContent = "";

      if (costRows.length === 0) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 4;
        td.className = "muted";
        td.textContent = "No expenses logged yet.";
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        for (const row of costRows) {
          const tr = document.createElement("tr");

          const tdDate = document.createElement("td");
          tdDate.className = "date-cell";
          tdDate.dataset.col = "date";
          tdDate.textContent = row.date;

          const tdDesc = document.createElement("td");
          tdDesc.dataset.col = "description";
          tdDesc.appendChild(renderInline(row.description));

          const tdAmount = document.createElement("td");
          tdAmount.className = "num";
          tdAmount.dataset.col = "amount";
          tdAmount.textContent =
            row.amount !== null ? formatCurrency(row.amount, symbol, currency) : row.amountRaw;

          const tdLink = document.createElement("td");
          tdLink.className = "link-col";
          tdLink.dataset.col = "link";
          tdLink.appendChild(renderCostLinkCell(row.linkRaw));

          tr.append(tdDate, tdDesc, tdAmount, tdLink);
          tbody.appendChild(tr);
        }

        const footTr = document.createElement("tr");
        const labelTd = document.createElement("td");
        labelTd.colSpan = 2;
        labelTd.textContent = `Total (${costRows.length} ${costRows.length === 1 ? "entry" : "entries"})`;

        const totalTd = document.createElement("td");
        totalTd.className = "num";
        totalTd.textContent = totalFormatted;

        const spacerTd = document.createElement("td");
        spacerTd.className = "tfoot-spacer";

        footTr.append(labelTd, totalTd, spacerTd);
        tfoot.appendChild(footTr);
      }
    }

    // Pending clinic treatment estimate callout directly beneath paid invoices
    const estimateCallout = document.getElementById("estimate-callout");
    if (estimateCallout) {
      estimateCallout.textContent = "";
      if (remainingClinicDue > 0 && meta.estimate_summary) {
        estimateCallout.hidden = false;
        const main = document.createElement("div");
        main.className = "estimate-callout-main";

        const titleEl = document.createElement("p");
        titleEl.className = "estimate-callout-title";
        titleEl.textContent =
          meta.estimate_title ||
          `Remaining Estimate Due: ${formatCurrency(remainingClinicDue, symbol, currency)}`;
        main.appendChild(titleEl);

        const descEl = document.createElement("p");
        descEl.className = "estimate-callout-desc";
        descEl.appendChild(renderInline(meta.estimate_summary));
        main.appendChild(descEl);

        estimateCallout.appendChild(main);

        if (meta.estimate_pdf && isSafeUrl(meta.estimate_pdf)) {
          const actions = document.createElement("div");
          actions.className = "estimate-callout-actions";
          actions.appendChild(
            createSafeLink("Treatment Estimate PDF ↗", meta.estimate_pdf, "btn btn-secondary btn-sm")
          );
          estimateCallout.appendChild(actions);
        }
      } else {
        estimateCallout.hidden = true;
      }
    }

    // Community Contributions table (shown automatically once rows are added in data.md)
    const contributionsSection = document.getElementById("contributions");
    const contributionsBadge = document.getElementById("contributions-total-badge");
    const contributionsTbody = document.getElementById("contributions-tbody");
    const contributionsTfoot = document.getElementById("contributions-tfoot");
    if (contributionsSection && contributionsTbody && contributionsTfoot) {
      contributionsTbody.textContent = "";
      contributionsTfoot.textContent = "";

      if (contributionRows.length > 0) {
        contributionsSection.hidden = false;
        if (contributionsBadge) {
          contributionsBadge.textContent = `${contributionsFormatted} received`;
        }

        for (const row of contributionRows) {
          const tr = document.createElement("tr");

          const tdDate = document.createElement("td");
          tdDate.className = "date-cell";
          tdDate.dataset.col = "date";
          tdDate.textContent = row.date;

          const tdDesc = document.createElement("td");
          tdDesc.dataset.col = "description";
          tdDesc.appendChild(renderInline(row.description));

          const tdAmount = document.createElement("td");
          tdAmount.className = "num";
          tdAmount.dataset.col = "amount";
          tdAmount.textContent =
            row.amount !== null ? formatCurrency(row.amount, symbol, currency) : row.amountRaw;

          const tdLink = document.createElement("td");
          tdLink.className = "link-col";
          tdLink.dataset.col = "link";
          tdLink.appendChild(renderCostLinkCell(row.linkRaw));

          tr.append(tdDate, tdDesc, tdAmount, tdLink);
          contributionsTbody.appendChild(tr);
        }

        const footTr = document.createElement("tr");
        const labelTd = document.createElement("td");
        labelTd.colSpan = 2;
        labelTd.textContent = `Total received (${contributionRows.length} ${contributionRows.length === 1 ? "contribution" : "contributions"})`;

        const totalTd = document.createElement("td");
        totalTd.className = "num";
        totalTd.textContent = contributionsFormatted;

        const spacerTd = document.createElement("td");
        spacerTd.className = "tfoot-spacer";

        footTr.append(labelTd, totalTd, spacerTd);
        contributionsTfoot.appendChild(footTr);
      } else {
        contributionsSection.hidden = true;
      }
    }

    // Updates Log
    const updates = parseUpdates(sections["updates log"] || sections["updates"]);
    const updatesList = document.getElementById("updates-list");
    const orderBtn = document.getElementById("updates-order-btn");
    let newestFirst = true;

    const renderUpdates = () => {
      if (!updatesList) return;
      updatesList.textContent = "";
      const ordered = newestFirst ? updates : [...updates].reverse();

      for (const entry of ordered) {
        const li = document.createElement("li");
        li.className = "timeline-item";

        const card = document.createElement("article");
        card.className = "update-card";

        if (entry.date) {
          const timeEl = document.createElement("span");
          timeEl.className = "update-date";
          timeEl.textContent = entry.date;
          card.appendChild(timeEl);
        }

        const titleEl = document.createElement("h3");
        titleEl.className = "update-title";
        titleEl.textContent = entry.title;
        card.appendChild(titleEl);

        const bodyEl = document.createElement("div");
        bodyEl.className = "prose";
        renderProseInto(bodyEl, entry.body);
        card.appendChild(bodyEl);

        li.appendChild(card);
        updatesList.appendChild(li);
      }
    };

    renderUpdates();
    if (orderBtn && updates.length > 1) {
      orderBtn.hidden = false;
      orderBtn.addEventListener("click", () => {
        newestFirst = !newestFirst;
        orderBtn.textContent = newestFirst ? "Newest first" : "Oldest first";
        renderUpdates();
      });
    }

    // How to Help
    const helpContent = document.getElementById("help-content");
    if (helpContent) {
      renderProseInto(helpContent, sections["how to help"]);
    }

    const upiDonateCard = document.getElementById("upi-donate-card");
    if (upiDonateCard) {
      upiDonateCard.textContent = "";
      if (validUpiId) {
        upiDonateCard.hidden = false;

        if (meta.upi_qr && isSafeUrl(meta.upi_qr)) {
          const qrBox = document.createElement("div");
          qrBox.className = "upi-qr-box";
          const qrImg = document.createElement("img");
          qrImg.src = meta.upi_qr.trim();
          qrImg.alt = `Scan UPI QR code to contribute to ${validUpiId}`;
          qrImg.loading = "lazy";
          qrBox.appendChild(qrImg);
          upiDonateCard.appendChild(qrBox);
        }

        const details = document.createElement("div");

        const eye = document.createElement("span");
        eye.className = "upi-donate-eyebrow";
        eye.textContent = "Direct UPI Contribution";

        const heading = document.createElement("h3");
        heading.className = "upi-donate-title";
        heading.textContent = "Help close the surgery shortfall";

        const nameLine = document.createElement("p");
        nameLine.className = "upi-donate-name";
        nameLine.textContent = meta.upi_name
          ? `Payee: ${meta.upi_name} · Any amount helps toward Pika's Dec 28 surgery & 7-day care.`
          : "Any amount helps toward Pika's Dec 28 surgery & 7-day care.";

        const idRow = document.createElement("div");
        idRow.className = "upi-id-row";
        const codeEl = document.createElement("code");
        codeEl.className = "upi-id-code";
        codeEl.textContent = validUpiId;

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "btn btn-primary btn-sm";
        copyBtn.textContent = "Copy UPI ID";
        bindCopyButton(copyBtn, validUpiId, "Copy UPI ID", "Copied ✓");

        idRow.append(codeEl, copyBtn);

        const linksRow = document.createElement("div");
        linksRow.className = "upi-donate-links";
        const upiPayUrl = buildUpiPayUrl(validUpiId, meta.upi_name, "Pika Surgery & Treatment");
        if (upiPayUrl) {
          const appBtn = document.createElement("a");
          appBtn.href = upiPayUrl;
          appBtn.className = "btn btn-secondary btn-sm";
          appBtn.textContent = "Open in UPI App ↗";
          linksRow.appendChild(appBtn);
        }

        const note = document.createElement("p");
        note.className = "upi-donate-note";
        note.textContent =
          "Every contribution is logged transparently with a redacted receipt under Community Contributions above.";

        details.append(eye, heading, nameLine, idRow, linksRow, note);
        upiDonateCard.appendChild(details);
      } else {
        upiDonateCard.hidden = true;
      }
    }

    const helpActions = document.getElementById("help-actions");
    if (helpActions) {
      helpActions.textContent = "";
      if (meta.x_post_url && isSafeUrl(meta.x_post_url)) {
        helpActions.appendChild(
          createSafeLink("View X thread & videos ↗", meta.x_post_url, "btn btn-primary")
        );
      }
      if (meta.caretaker_url && isSafeUrl(meta.caretaker_url)) {
        helpActions.appendChild(
          createSafeLink(
            `Message ${meta.caretaker || "caretaker"} ↗`,
            meta.caretaker_url,
            "btn btn-secondary"
          )
        );
      }
    }

    // Footer caretaker
    const footerCaretaker = document.getElementById("footer-caretaker");
    if (footerCaretaker) {
      footerCaretaker.textContent = meta.caretaker || "Anomit (@anomit)";
      if (meta.caretaker_url && isSafeUrl(meta.caretaker_url)) {
        footerCaretaker.href = meta.caretaker_url;
      }
    }

    if (window.location.hash) {
      const targetId = window.location.hash.slice(1);
      const target = document.getElementById(targetId);
      if (target && !target.hidden) {
        requestAnimationFrame(() => target.scrollIntoView({ behavior: "instant" }));
      }
    }
  }

  async function init() {
    setupCopyLink();
    try {
      const response = await fetch(DATA_URL, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`Could not load ${DATA_URL} (HTTP ${response.status})`);
      }
      const markdown = await response.text();
      const doc = parseDocument(markdown);
      renderApp(doc);
    } catch (err) {
      const banner = document.getElementById("load-error");
      if (banner) {
        banner.hidden = false;
        banner.textContent =
          "Could not load data.md. If you opened index.html directly from disk (file://), start a local server such as `python3 -m http.server 8000` or view data.md directly.";
      }
      console.error(err);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
