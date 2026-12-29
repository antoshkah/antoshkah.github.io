// feed renderer: the moment page and the photo viewer on /feed, plus the data helpers (prepare, demo data,
// dates) that /feed and the admin page (/post) share.
//
// the feed is a list of moments: each one a 16:9 cover with its title laid over it. opening one shows the cover
// at the top with the title, then the date, location, description and the rest of the photos.
//
// Feed.mount(root, data, { hash: true }) draws everything; with hash on, an open moment gets its own address
// (#m/<id>) so it can be linked to, and the back button closes it.
//
// data shape (the Worker's /feed returns the same thing):
//   { profile: { name, bio, avatar },
//     moments: [ { id, title, description, location, date: "YYYY-MM-DD", created_at, likes?, media: [item] } ] }
//   item: { kind: "image" | "video", key?, src, thumb?, poster?, w?, h?, duration? }   the first item is the cover
//
// likes: a moment is liked as a whole, not photo by photo. openMoment takes an optional like(moment, host) hook:
// feed.js only makes the empty spot (host), at the end of the date line; the hook fills it (the /feed page puts a
// React Bits PulseHeart there) and returns a cleanup function. without the hook there's no heart.
//
// a moment page opens over everything (a modal dialog), or with ctx.host inside that element, under its other layers:
// /feed opens it in the feed, so its nav stays on top (the nav's exit button is then the way back). either way it has
// no back button of its own: escape, the browser's back button, or the page around it closes it.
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

  // text with its web addresses (https://…, http://…, www.…) as links that open in a new tab. built from text nodes
  // and <a>s, never html, so nothing typed can become markup; and only those three starts make a link, so no other
  // kind of address (javascript:…) can. punctuation ending the sentence isn't part of an address, nor a closing
  // bracket without its opening one: "see https://x.com/a." links https://x.com/a
  const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
  const count = (s, c) => s.split(c).length - 1;

  function linked(tag, cls, value) {
    const node = el(tag, cls);
    let at = 0;
    for (const found of value.matchAll(URL_RE)) {
      let url = found[0];
      for (;;) {
        const end = url.slice(-1);
        if (/[.,;:!?'"]/.test(end)) url = url.slice(0, -1);
        else if (end === ")" && count(url, "(") < count(url, ")")) url = url.slice(0, -1);
        else if (end === "]" && count(url, "[") < count(url, "]")) url = url.slice(0, -1);
        else break;
      }
      if (found.index > at) node.appendChild(document.createTextNode(value.slice(at, found.index)));
      const a = el("a", "", {
        href: (/^www\./i.test(url) ? "https://" : "") + url,
        target: "_blank",
        rel: "noopener noreferrer",
      });
      a.textContent = url;
      node.appendChild(a);
      at = found.index + url.length;
    }
    if (at < value.length) node.appendChild(document.createTextNode(value.slice(at)));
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
        likes: Number(m.likes) || 0,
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

  // a spot for the moment's like button; clicks on it go no further
  function likeSpot(cls, moment, like, cleanups) {
    if (!like || !moment) return null;
    const host = el("div", "fd-like " + cls);
    ["click", "pointerdown", "keydown"].forEach((ev) => host.addEventListener(ev, (e) => e.stopPropagation()));
    const done = like(moment, host);
    if (typeof done === "function") cleanups.push(done);
    return host;
  }

  // ---------- full screen photo viewer (swipe or arrows) ----------
  function openLightbox(media, start, title) {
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

    let index = start;
    const sync = () => {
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
    let cleanups = []; // the like button, to take down when the page is redrawn or closed
    const dlg = el("dialog", "mo-view");
    dlg.autofocus = true;
    (ctx.host || document.body).appendChild(dlg);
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
        hero.addEventListener("click", () => openLightbox(m.media, 0, m.title));
        page.appendChild(hero);
      }

      const body = el("div", "mo-body");
      const meta = el("p", "mo-meta");
      const when = text("time", "", fmtDate(m.date));
      when.setAttribute("datetime", m.date);
      meta.appendChild(when);
      if (m.location) {
        const where = el("span", "mo-location");
        where.innerHTML = iconSvg("pin");
        where.appendChild(document.createTextNode(m.location));
        meta.appendChild(where);
      }
      // the moment's one like button, at the end of the date line
      const heart = likeSpot("mo-like", m, like, cleanups);
      if (heart) meta.appendChild(heart);
      body.appendChild(meta);
      if (m.description) body.appendChild(linked("p", "mo-desc", m.description));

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
          b.addEventListener("click", () => openLightbox(viewable, k + offset, m.title));
          gallery.appendChild(b);
        });
        body.appendChild(gallery);
      }
      page.appendChild(body);
    }

    // escape closes it. a modal dialog does that by itself; one opened in a page needs telling (but not while the
    // photo viewer is open over it: escape closes that first)
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog.lb[open]")) return;
      dlg.close();
    };

    dlg.addEventListener("close", () => {
      dlg.querySelectorAll("video").forEach((v) => v.pause());
      cleanups.forEach((fn) => fn());
      document.removeEventListener("keydown", onKey);
      dlg.remove();
      unlockScroll();
      if (ctx.onClose) ctx.onClose();
    });

    show(moment);
    lockScroll();
    if (ctx.host) {
      dlg.classList.add("mo-in-page");
      document.addEventListener("keydown", onKey);
      dlg.show();
    } else {
      dlg.showModal();
    }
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
    // the archive: square placeholder photos in a spread of colours
    const archive = Array.from({ length: 36 }, (_, i) => {
      const hue = (i * 47) % 360;
      const p = P(String(i + 1), `hsl(${hue} 45% 70%)`, `hsl(${(hue + 40) % 360} 40% 28%)`, 800, 800);
      return Object.assign(p, { id: "a" + i, created_at: t - i * 86400000 });
    });
    // monologue: a few folders, one left empty and one inside another (parent). demo entries carry their text (the
    // api's are fetched when opened); the first is written in markdown
    const ago = (n) => t - n * 86400000;
    const monologue = {
      folders: [
        { id: "f1", name: "notes", entries: [
          { id: "e1", title: "on keeping a list", description: "why the small things are worth writing down.", created_at: ago(2),
            // written in markdown, like the real ones can be: a heading, bold, italics, a list, a quote
            body: "most days nothing happens, which is exactly why it's **worth writing down**.\n\n" +
              "## what goes on it\n\n- the weather, roughly\n- one thing someone said\n- *anything* that made the day " +
              "different\n\na list doesn't have to be clever. it only has to be there when you look back.\n\n" +
              "> the small things are the ones you forget first.\n\nthis one started on a train, on the back of a ticket." },
          { id: "e2", title: "the walk home", description: "twenty minutes, the same street, a different light every day.",
            created_at: ago(9), body: "left at the bakery, right at the church, straight on until the river.\n\n" +
              "in winter it's dark by the second corner. in june the light lasts the whole way, and longer." },
        ] },
        { id: "f2", name: "ideas", entries: [
          { id: "e3", title: "a site that follows the weather", description: "the background could take the colour of the sky outside.",
            created_at: ago(30), body: "grey on grey days, blue on blue ones.\n\nsomething like https://open-meteo.com could tell " +
              "it what the sky is doing, without a key." },
        ] },
        { id: "f3", name: "drafts", entries: [] },
        { id: "f4", name: "small ones", parent: "f2", entries: [
          { id: "e4", title: "a clock that only shows the season", description: "for when the hour doesn't matter.",
            created_at: ago(40), body: "four faces: the light, the leaves, the coat on the hook, the length of the evening." },
        ] },
      ],
    };
    // stereo: reviewed albums with drawn covers, the last reviewed first. they're made up, so they have no links, but
    // the first one's buttons go to the services' searches for its name. one isn't scored yet
    const song = (name, sec, score) => ({ name, ms: sec * 1000, score });
    const tracks = (list) => list.map((t, i) => Object.assign({ n: i + 1, disc: 1 }, t));
    const album = (id, title, artist, year, bg, ink, score, date, list) =>
      ({ id, title, artist, year, bg, score, date, tracks: tracks(list),
        cover: P(title, bg, ink, 800, 800).src, spotify: "", apple: "" });
    const stereo = {
      albums: [
        Object.assign(album("s1", "quiet hours", "the placeholders", "2024", "#2f4858", "#e7d9c4", 8.5, day(3),
          [song("first light", 201, 7.5), song("low tide", 254, 9.5), song("paper boats", 188, 8),
            song("the long way", 312, 8.5), song("static", 176, 6.5), song("night bus", 243, 9)]),
          { spotify: "https://open.spotify.com/search/quiet%20hours", apple: "https://music.apple.com/us/search?term=quiet%20hours" }),
        album("s2", "summer in the city", "demo band", "2023", "#e9a15b", "#3b2410", 7, day(12),
          [song("intro", 62, 5), song("heatwave", 215, 8), song("rooftops", 198, 7.5), song("ice cream van", 184, 6),
            song("outro", 95, 5.5)]),
        album("s3", "grey area", "nobody in particular", "2025", "#8c8c8c", "#1c1c1c", 6.5, day(20),
          [song("fog", 230, 3.5), song("concrete", 205, 7), song("drizzle", 260, 6.5)]),
        album("s4", "new arrival", "still listening", "2026", "#6b4fa3", "#f0e6ff", null, day(25),
          [song("one", 180, null), song("two", 200, null), song("three", 220, null)]),
      ],
      // a real song of the day for today (frank ocean, "nikes") and a real set (fred again.., boiler room london),
      // so the players can be seen
      days: [{ date: new Date().toLocaleDateString("en-CA"), spotify: "https://open.spotify.com/track/19YKaevk2bce4odJkP5L22" }],
      set: { youtube: "https://www.youtube.com/watch?v=c0-hvjV2A5Y" },
    };
    // likes on demo moments are only remembered by this browser
    return {
      archive,
      monologue,
      stereo,
      moments: [
        { id: "d1", title: "sunday at the beach", date: day(1), created_at: t, location: "costa da caparica", backdrop: true, likes: 12,
          description: "the dogs found the sea before we did.",
          media: [P("cover", "#c9a27e", "#5b4030", 1920, 1080), P("2", "#7e9cc9", "#26344d", 1080, 1350), P("3", "#9cc97e", "#2f4d26", 1080, 1080),
                  P("4", "#d9a5a0", "#5c2f2b", 1350, 1080), P("5", "#a0c3d9", "#2b475c", 1080, 1440)] },
        { id: "d2", title: "joão's 25th", date: day(9), created_at: t, location: "lisbon", likes: 3,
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
    };
  }

  window.Feed = { mount, prepare, demoData, fmtDate, today, openMoment, openLightbox };
})();
