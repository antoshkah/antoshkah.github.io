// feed renderer, shared by the feed page (/feed) and the admin preview (/post).
//
// the feed is a list of moments: each one a 16:9 cover with its title laid over it. opening one shows the cover
// at the top with the title, then the date, location, description and the rest of the photos.
//
// Feed.mount(root, data, { hash: true }) draws everything; with hash on, an open moment gets its own address
// (#m/<id>) so it can be linked to, and the back button closes it.
//
// data shape (the Worker's /feed returns the same thing):
//   { profile: { name, bio, avatar },
//     moments: [ { id, title, description, location, date: "YYYY-MM-DD", created_at, media: [item] } ] }
//   item: { kind: "image" | "video", key?, likes?, src, thumb?, poster?, w?, h?, duration? }   the first item is the cover
//
// likes: openMoment / openLightbox take an optional like(item, host) hook. feed.js only makes the empty spot (host)
// on each photo; the hook fills it (the /feed page puts a React Bits PulseHeart there) and returns a cleanup
// function. without the hook (the /post preview) there are no hearts.
(function () {
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- helpers ----------
  function el(tag, cls, attrs) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (attrs) for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }

  function text(tag, cls, value) {
    const node = el(tag, cls);
    node.textContent = value;
    return node;
  }

  function iconSvg(name) {
    const paths = {
      close: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
      prev: '<polyline points="15 18 9 12 15 6"/>',
      next: '<polyline points="9 18 15 12 9 6"/>',
      play: '<polygon points="8 5 19 12 8 19 8 5" fill="currentColor"/>',
      pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    };
    return (
      '<svg class="fd-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + "</svg>"
    );
  }

  // while a moment (or the photo viewer) is open, the feed underneath stays put instead of scrolling along
  let locks = 0;
  function lockScroll() {
    if (locks++ === 0) document.documentElement.classList.add("fd-locked");
  }
  function unlockScroll() {
    if (--locks <= 0) {
      locks = 0;
      document.documentElement.classList.remove("fd-locked");
    }
  }

  function iconButton(cls, name, label) {
    const b = el("button", "fd-btn " + cls, { type: "button", "aria-label": label, title: label });
    b.innerHTML = iconSvg(name);
    return b;
  }

  function isoFromTs(ts) {
    const d = new Date(ts);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  const today = () => isoFromTs(Date.now());

  function fmtDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return d + " " + MONTHS[m - 1] + " " + y;
  }

  const thumbOf = (item) => (item.kind === "video" ? item.poster || "" : item.thumb || item.src);

  // videos play silently while on screen, like moving photos
  const autoplay =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) =>
            entries.forEach((en) => {
              if (en.isIntersecting) en.target.play().catch(() => {});
              else en.target.pause();
            }),
          { threshold: 0.4 }
        )
      : null;

  function mediaEl(item, opts) {
    opts = opts || {};
    if (item.kind === "video") {
      const v = el("video", "", { muted: "", loop: "", playsinline: "", preload: "none" });
      v.muted = true;
      if (item.poster) v.poster = item.poster;
      else v.preload = "metadata"; // no poster: load just enough to paint the first frame
      v.src = item.poster ? item.src : item.src + "#t=0.1"; // #t makes Safari show a frame instead of black
      if (autoplay && !reducedMotion) autoplay.observe(v);
      else v.preload = "metadata";
      return v;
    }
    const img = el("img", "", { alt: opts.alt || "", loading: opts.eager ? "eager" : "lazy", decoding: "async" });
    img.src = opts.large ? item.src : thumbOf(item);
    return img;
  }

  // ---------- data ----------
  function prepare(raw) {
    const cfg = window.FEED_CONFIG || {};
    raw = raw || {};
    const moments = (Array.isArray(raw.moments) ? raw.moments : [])
      .filter((m) => m && Array.isArray(m.media) && m.media.length)
      .map((m) => ({
        id: String(m.id),
        title: m.title || "",
        description: m.description || "",
        location: m.location || "",
        backdrop: !!m.backdrop, // the moment's page uses its cover, blurred, as the background
        created_at: m.created_at || Date.now(),
        date: /^\d{4}-\d{2}-\d{2}$/.test(m.date || "") ? m.date : isoFromTs(m.created_at || Date.now()),
        media: m.media,
        cover: m.media[0],
        photos: m.media.slice(1),
      }))
      .sort((a, b) => (a.date === b.date ? b.created_at - a.created_at : a.date < b.date ? 1 : -1));
    const byId = {};
    moments.forEach((m) => (byId[m.id] = m));
    return { profile: Object.assign({}, cfg.profile || {}, raw.profile || {}), moments, byId };
  }

  // the 16:9 cover with the title over it; used in the feed and at the top of a moment
  function cover(moment, opts) {
    opts = opts || {};
    const box = el("div", "mo-cover");
    box.appendChild(mediaEl(moment.cover, { large: true, eager: opts.eager, alt: moment.title }));
    const over = el("div", "mo-over");
    over.appendChild(text(opts.heading ? "h1" : "h2", "mo-title", moment.title || "untitled"));
    if (opts.date) over.appendChild(text("span", "mo-date", fmtDate(moment.date)));
    box.appendChild(over);
    return box;
  }

  function card(moment, onOpen) {
    const b = el("button", "mo-card", { type: "button", "aria-label": (moment.title || "moment") + ", " + fmtDate(moment.date) });
    b.appendChild(cover(moment, { date: true }));
    b.addEventListener("click", onOpen);
    return b;
  }

  // a spot for a like button on a photo; clicks on it don't open the photo underneath
  function likeSpot(cls, item, like, cleanups) {
    if (!like || !item || !item.key) return null;
    const host = el("div", "fd-like " + cls);
    ["click", "pointerdown", "keydown"].forEach((ev) => host.addEventListener(ev, (e) => e.stopPropagation()));
    const done = like(item, host);
    if (typeof done === "function") cleanups.push(done);
    return host;
  }

  // ---------- full screen photo viewer (swipe or arrows) ----------
  function openLightbox(media, start, title, like) {
    const dlg = el("dialog", "lb");
    dlg.autofocus = true;
    document.body.appendChild(dlg);
    const track = el("div", "lb-track");
    media.forEach((item) => {
      const slide = el("div", "lb-slide");
      if (item.kind === "video") {
        const v = el("video", "", { controls: "", playsinline: "", loop: "", preload: "metadata" });
        if (item.poster) v.poster = item.poster;
        v.src = item.poster ? item.src : item.src + "#t=0.1";
        slide.appendChild(v);
      } else {
        const img = el("img", "", { alt: title || "", decoding: "async" });
        img.src = item.src;
        slide.appendChild(img);
      }
      track.appendChild(slide);
    });
    const close = iconButton("lb-close", "close", "close");
    const prev = iconButton("lb-prev", "prev", "previous");
    const next = iconButton("lb-next", "next", "next");
    const count = el("span", "lb-count");
    dlg.append(track, close, prev, next, count);

    // the like button for whichever photo is showing: redrawn when the photo changes
    let likeHost = null;
    let likeFor = null;
    let likeCleanups = [];
    const syncLike = () => {
      if (!like || media[index] === likeFor) return;
      likeFor = media[index];
      likeCleanups.forEach((fn) => fn());
      likeCleanups = [];
      if (likeHost) likeHost.remove();
      likeHost = likeSpot("lb-like", likeFor, like, likeCleanups);
      if (likeHost) dlg.appendChild(likeHost);
    };

    let index = start;
    const sync = () => {
      syncLike();
      count.textContent = index + 1 + " / " + media.length;
      prev.hidden = index === 0;
      next.hidden = index === media.length - 1;
      [...track.children].forEach((s, k) => {
        const v = s.querySelector("video");
        if (v && k !== index) v.pause();
      });
    };
    const goTo = (i, smooth) => {
      index = Math.max(0, Math.min(media.length - 1, i));
      track.scrollTo({ left: index * track.clientWidth, behavior: smooth && !reducedMotion ? "smooth" : "auto" });
      sync();
    };
    track.addEventListener("scroll", () => {
      const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      if (i !== index) {
        index = i;
        sync();
      }
    });
    prev.addEventListener("click", () => goTo(index - 1, true));
    next.addEventListener("click", () => goTo(index + 1, true));
    close.addEventListener("click", () => dlg.close());
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") goTo(index - 1, true);
      if (e.key === "ArrowRight") goTo(index + 1, true);
    });
    dlg.addEventListener("close", () => {
      track.querySelectorAll("video").forEach((v) => v.pause());
      likeCleanups.forEach((fn) => fn());
      dlg.remove();
      unlockScroll();
    });
    lockScroll();
    dlg.showModal();
    requestAnimationFrame(() => goTo(start, false));
    return dlg;
  }

  // ---------- one moment, full page ----------
  function openMoment(moment, list, ctx) {
    ctx = ctx || {};
    const like = ctx.like;
    let cleanups = []; // like buttons to take down when the page is redrawn or closed
    const dlg = el("dialog", "mo-view");
    dlg.autofocus = true;
    document.body.appendChild(dlg);
    // optional background: the cover, blurred, fixed behind the whole page
    const backdrop = el("div", "mo-backdrop", { "aria-hidden": "true" });
    const backdropImg = el("img", "", { alt: "" });
    backdrop.appendChild(backdropImg);
    const page = el("article", "mo-page");
    dlg.append(backdrop, page);

    function show(m) {
      dlg.querySelectorAll("video").forEach((v) => v.pause());
      cleanups.forEach((fn) => fn());
      cleanups = [];
      page.innerHTML = "";
      dlg.scrollTop = 0;
      dlg.classList.toggle("has-backdrop", m.backdrop);
      if (m.backdrop) backdropImg.src = thumbOf(m.cover);
      else backdropImg.removeAttribute("src");

      // with the blurred background on, the cover is only the background: the page starts with the title.
      // otherwise the cover sits at the top with the title over it
      const viewable = m.backdrop ? m.photos : m.media; // what the full screen viewer swipes through
      const offset = m.backdrop ? 0 : 1; // where the other photos start in it
      if (m.backdrop) {
        const head = el("header", "mo-plain-head");
        head.appendChild(text("h1", "mo-plain-title", m.title || "untitled"));
        page.appendChild(head);
      } else {
        const hero = cover(m, { eager: true, heading: true });
        hero.classList.add("mo-hero");
        hero.addEventListener("click", () => openLightbox(m.media, 0, m.title, like));
        const heart = likeSpot("mo-hero-like", m.cover, like, cleanups);
        if (heart) hero.appendChild(heart);
        page.appendChild(hero);
      }

      const body = el("div", "mo-body");
      const meta = el("p", "mo-meta");
      const when = text("time", "", fmtDate(m.date));
      when.setAttribute("datetime", m.date);
      meta.appendChild(when);
      if (m.location) {
        const where = el("a", "mo-location", {
          href: "https://www.openstreetmap.org/search?query=" + encodeURIComponent(m.location),
          target: "_blank",
          rel: "noopener",
        });
        where.innerHTML = iconSvg("pin");
        where.appendChild(document.createTextNode(m.location));
        meta.appendChild(where);
      }
      body.appendChild(meta);
      if (m.description) body.appendChild(text("p", "mo-desc", m.description));

      if (m.photos.length) {
        const gallery = el("div", "mo-gallery");
        m.photos.forEach((item, k) => {
          const b = el("button", "mo-shot", { type: "button", "aria-label": "view photo " + (k + 2) });
          if (item.w && item.h) b.style.aspectRatio = item.w + " / " + item.h;
          b.appendChild(mediaEl(item, { large: m.photos.length < 3 }));
          if (item.kind === "video") {
            const badge = el("span", "mo-badge");
            badge.innerHTML = iconSvg("play");
            b.appendChild(badge);
          }
          b.addEventListener("click", () => openLightbox(viewable, k + offset, m.title, like));
          const heart = likeSpot("mo-shot-like", item, like, cleanups);
          if (heart) {
            // the heart sits on the photo, beside its button rather than inside it (no button in a button)
            const wrap = el("div", "mo-shot-wrap");
            wrap.append(b, heart);
            gallery.appendChild(wrap);
          } else gallery.appendChild(b);
        });
        body.appendChild(gallery);
      }

      // back to the feed: the site's usual back arrow, at the bottom
      const back = el("button", "icon-button back-button mo-back", { type: "button", "aria-label": "back to feed", title: "back to feed" });
      back.innerHTML =
        '<svg class="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
        'stroke-linejoin="round" aria-hidden="true"><path class="back-tail" d="M20 19C20 14 16 10 11 10H5"></path><polyline points="9 14 5 10 9 6"></polyline></svg>';
      // let the arrow swoop first, like the site's other back buttons
      back.addEventListener("click", () => {
        if (reducedMotion) return dlg.close();
        if (window.backArrowGo) window.backArrowGo(back); // from script.js (the /post preview doesn't load it)
        else back.classList.add("back-nudge");
        setTimeout(() => dlg.close(), 480);
      });
      body.appendChild(back);
      page.appendChild(body);
    }

    dlg.addEventListener("close", () => {
      dlg.querySelectorAll("video").forEach((v) => v.pause());
      cleanups.forEach((fn) => fn());
      dlg.remove();
      unlockScroll();
      if (ctx.onClose) ctx.onClose();
    });

    show(moment);
    lockScroll();
    dlg.showModal();
    // start focus on the page itself, not its first link (which would show the location underlined)
    page.tabIndex = -1;
    page.focus({ preventScroll: true });
    return dlg;
  }

  // ---------- the whole thing ----------
  function mount(root, raw, opts) {
    opts = opts || {};
    const useHash = opts.hash !== false;
    const data = prepare(raw);
    let openDlg = null;
    let pushed = false; // the open moment was opened from the list (so "back" returns to it)

    root.innerHTML = "";
    // the page title: "feed" in cut-out newspaper letters, like the rest of the site
    const head = el("h1", "fd-title", { "aria-label": "feed" });
    "feed".split("").forEach((ch) => head.appendChild(text("span", "wip-cut", ch)));
    head.querySelectorAll("span").forEach((s) => s.setAttribute("aria-hidden", "true"));

    const list = el("div", "mo-list");
    data.moments.forEach((m) => list.appendChild(card(m, () => open(m.id, true))));
    if (!data.moments.length) list.appendChild(text("p", "fd-empty", "nothing here yet."));
    root.append(head, list);

    function show(id) {
      const m = data.byId[id];
      if (!m || openDlg) return;
      openDlg = openMoment(m, data.moments, {
        onShow: (next) => useHash && history.replaceState(null, "", "#m/" + next.id),
        onClose: () => {
          openDlg = null;
          const wasPushed = pushed;
          pushed = false;
          if (!useHash || !location.hash.startsWith("#m/")) return;
          if (wasPushed) history.back();
          else history.replaceState(null, "", location.pathname + location.search);
        },
      });
    }

    function open(id, fromList) {
      if (!useHash) return show(id);
      pushed = !!fromList;
      location.hash = "m/" + id; // the hashchange listener opens it
    }

    if (useHash) {
      const sync = () => {
        const match = /^#m\/(.+)$/.exec(location.hash);
        if (match) show(decodeURIComponent(match[1]));
        else if (openDlg) {
          pushed = false;
          openDlg.close();
        }
      };
      window.addEventListener("hashchange", sync);
      sync();
    }

    return { data, open: (id) => show(id) };
  }

  // ---------- demo data: placeholder photos so the layout can be judged before anything is uploaded ----------
  function placeholder(label, a, b, w, h) {
    const size = Math.round(Math.min(w, h) / 12);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/>` +
      `<stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>` +
      `<text x="50%" y="42%" fill="rgba(255,255,255,.85)" font-family="monospace" font-size="${size}" ` +
      `text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;
    const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    return { kind: "image", src, thumb: src, w, h };
  }

  function demoData() {
    const P = placeholder;
    const day = (n) => isoFromTs(Date.now() - n * 86400000);
    const t = Date.now();
    // demo photos get made-up keys, so the like buttons show (likes on them are only remembered by this browser)
    const keyed = (data) => {
      data.moments.forEach((m) => m.media.forEach((item, i) => (item.key = "demo-" + m.id + "-" + i)));
      return data;
    };
    // the archive: square placeholder photos in a spread of colours
    const archive = Array.from({ length: 36 }, (_, i) => {
      const hue = (i * 47) % 360;
      const p = P(String(i + 1), `hsl(${hue} 45% 70%)`, `hsl(${(hue + 40) % 360} 40% 28%)`, 800, 800);
      return Object.assign(p, { id: "a" + i, key: "demo-archive-" + i, likes: 0, created_at: t - i * 86400000 });
    });
    return keyed({
      archive,
      moments: [
        { id: "d1", title: "sunday at the beach", date: day(1), created_at: t, location: "costa da caparica", backdrop: true,
          description: "the dogs found the sea before we did.",
          media: [P("cover", "#c9a27e", "#5b4030", 1920, 1080), P("2", "#7e9cc9", "#26344d", 1080, 1350), P("3", "#9cc97e", "#2f4d26", 1080, 1080),
                  P("4", "#d9a5a0", "#5c2f2b", 1350, 1080), P("5", "#a0c3d9", "#2b475c", 1080, 1440)] },
        { id: "d2", title: "joão's 25th", date: day(9), created_at: t, location: "lisbon",
          description: "a tall cover photo still fills the 16:9 box, cropped from the middle.",
          media: [P("tall cover, cropped", "#d0b49f", "#4a362a", 1080, 1350), P("2", "#9fd0c6", "#2a4a44", 1080, 1350), P("3", "#c6c6c6", "#3a3a3a", 1920, 1080)] },
        { id: "d3", title: "mc cat", date: day(15), created_at: t, location: "", description: "just a cover: no other photos, no location.",
          media: [{ kind: "image", src: "../images/mc-cat.jpg", thumb: "../images/mc-cat.jpg", w: 1000, h: 1000 }] },
        { id: "d4", title: "new chain, same bike", date: day(40), created_at: t, location: "sintra", description: "",
          media: [P("cover", "#8fa7a0", "#24332f", 1920, 1080), P("2", "#d0c39f", "#4a412a", 1350, 1080)] },
        { id: "d5", title: "first ride of the year", date: day(330), created_at: t, location: "serra da arrábida", description: "",
          media: [P("cover", "#a5b8d9", "#2b375c", 1920, 1080), P("2", "#c3d9a5", "#475c2b", 1080, 1350)] },
        { id: "d6", title: "new year, same faces", date: day(400), created_at: t, location: "porto", description: "a moment from the year before, so the years can be judged.",
          media: [P("cover", "#d9c3a5", "#5c472b", 1920, 1080), P("2", "#a5d9cf", "#2b5c55", 1080, 1080)] },
        { id: "d7", title: "summer, finally", date: day(520), created_at: t, location: "algarve", description: "",
          media: [P("cover", "#e0b08a", "#6b3a1f", 1920, 1080)] },
      ],
    });
  }

  window.Feed = { mount, prepare, demoData, fmtDate, today, openMoment, openLightbox };
})();
