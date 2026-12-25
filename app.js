(() => {
  "use strict";

  const DATA_URL = "./data.md";

  function isSafeUrl(raw) {
    if (!raw || typeof raw !== "string") return false;
    const trimmed = raw.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("//")) return false;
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
        photos.push({
          alt: match[1].trim() || "Photo of Pika",
          src: match[2].trim(),
          caption: (match[3] || match[1] || "").trim(),
        });
      }
    }
    return photos;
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
    const captionEl = document.getElementById("lightbox-caption");
    const closeBtn = document.getElementById("lightbox-close");

    if (!dialog || !imgEl || !captionEl || !closeBtn) {
      return () => {};
    }

    const close = () => {
      if (dialog.open) dialog.close();
      imgEl.removeAttribute("src");
    };

    closeBtn.addEventListener("click", close);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
    dialog.addEventListener("close", () => {
      imgEl.removeAttribute("src");
    });

    return (photo) => {
      if (!isSafeUrl(photo.src)) return;
      imgEl.src = photo.src;
      imgEl.alt = photo.alt;
      captionEl.textContent = photo.caption || photo.alt;
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        window.open(photo.src, "_blank", "noopener,noreferrer");
      }
    };
  }

  function setupCopyLink() {
    const btn = document.getElementById("copy-link-btn");
    if (!btn) return;
    let resetTimer = null;

    btn.addEventListener("click", async () => {
      const url = window.location.href.split("#")[0];
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
          copied = true;
        }
      } catch {
        copied = false;
      }

      if (!copied) {
        const input = document.createElement("textarea");
        input.value = url;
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

      btn.textContent = copied ? "Link copied!" : "Copy URL from address bar";
      btn.classList.toggle("is-copied", copied);
      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        btn.textContent = "Copy portal link";
        btn.classList.remove("is-copied");
      }, 2600);
    });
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
        { label: "Boarding Paid Until", value: meta.boarding_until || "Ongoing" },
        { label: "Spent So Far", value: totalFormatted, tabular: true },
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

    // Photos strip
    const openLightbox = setupLightbox();
    const photos = parsePhotos(sections["photos"]);
    const photoStrip = document.getElementById("photo-strip");
    if (photoStrip) {
      photoStrip.textContent = "";
      for (const photo of photos) {
        const figure = document.createElement("figure");
        figure.className = "photo-card";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "photo-btn";
        btn.setAttribute("aria-label", `Enlarge photo: ${photo.caption || photo.alt}`);
        btn.addEventListener("click", () => openLightbox(photo));

        const thumbWrap = document.createElement("div");
        thumbWrap.className = "photo-thumb-wrap";
        const img = document.createElement("img");
        const applyFocalPoint = () => {
          if (img.naturalHeight > img.naturalWidth * 1.2) {
            img.style.objectPosition = "center 32%";
          }
        };
        img.addEventListener("load", applyFocalPoint);
        img.src = photo.src;
        img.alt = photo.alt;
        img.loading = "lazy";
        if (img.complete && img.naturalWidth > 0) applyFocalPoint();
        thumbWrap.appendChild(img);

        const cap = document.createElement("figcaption");
        cap.className = "photo-caption";
        cap.textContent = photo.caption || photo.alt;

        btn.append(thumbWrap, cap);
        figure.appendChild(btn);
        photoStrip.appendChild(figure);
      }
    }

    // Current Status
    const statusContent = document.getElementById("status-content");
    if (statusContent) {
      renderProseInto(statusContent, sections["current status"]);
    }

    // Video Gallery
    const videos = parseVideosTable(sections["videos"] || sections["video gallery"]);
    const videosSection = document.getElementById("videos");
    const videoGrid = document.getElementById("video-grid");
    const videosCount = document.getElementById("videos-count");
    const heroMediaBar = document.getElementById("hero-media-bar");
    const videosJumpLink = document.getElementById("videos-jump-link");

    if (videosSection && videoGrid) {
      videoGrid.textContent = "";
      if (videos.length > 0) {
        videosSection.hidden = false;
        if (heroMediaBar) heroMediaBar.hidden = false;
        if (videosJumpLink) {
          videosJumpLink.textContent = `Watch ${videos.length} rescue & vet ${videos.length === 1 ? "clip" : "clips"} ↓`;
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
