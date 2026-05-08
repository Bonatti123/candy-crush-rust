import { useState, useEffect, useCallback, useRef } from "react";
import "./App.css";
import initWasm, { Game } from "./wasm/game_wasm.js";

// SVGs de los 6 tipos de caramelos (cada uno con forma y color distinto)
const CANDY_SVGS = [
  <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#ff4757"/><circle cx="12" cy="12" r="6" fill="#ff6b81"/></svg>,
  <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4" fill="#2ed573"/><rect x="6" y="6" width="12" height="12" rx="2" fill="#7bed9f"/></svg>,
  <svg viewBox="0 0 24 24"><polygon points="12,2 22,22 2,22" fill="#ffa502"/><polygon points="12,6 19,19 5,19" fill="#ffbe76"/></svg>,
  <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#1e90ff"/><rect x="8" y="8" width="8" height="8" rx="2" fill="#70a1ff"/></svg>,
  <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="8" fill="#a855f7"/><circle cx="12" cy="12" r="4" fill="#c77dff"/></svg>,
  <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#ff6348"/><circle cx="12" cy="12" r="6" fill="#ff7f50"/></svg>,
];

// Crea un caramelo aleatorio. Entre más alto el nivel, más colores disponibles
function createCandy(level) {
  const maxColors = Math.min(6, 4 + Math.floor(level / 3));
  return { color: Math.floor(Math.random() * maxColors), powerup: null };
}

// Genera un tablero 8x8 lleno de caramelos nuevos
function createBoard() {
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => createCandy(1)),
  );
}

// Calcula el puntaje necesario para subir de nivel (crece 25% por nivel)
function getTarget(lvl) {
  return Math.floor(1000 * Math.pow(1.25, lvl - 1));
}

// Intercambia dos caramelos en el tablero (devuelve copia nueva)
function swapBoard(b, r1, c1, r2, c2) {
  const nb = b.map((row) => row.map((c) => ({ ...c })));
  const t = nb[r1][c1];
  nb[r1][c1] = nb[r2][c2];
  nb[r2][c2] = t;
  return nb;
}

// Busca todas las líneas de 3+ caramelos del mismo color (horizontal y vertical)
function findMatches(b) {
  const matches = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (!b[r][c]) continue;
      const col = b[r][c].color;
      if (c + 2 < 8 && b[r][c + 1] && b[r][c + 1].color === col && b[r][c + 2] && b[r][c + 2].color === col) {
        let e = c + 2;
        while (e + 1 < 8 && b[r][e + 1] && b[r][e + 1].color === col) e++;
        for (let i = c; i <= e; i++) matches.push([r, i]);
      }
      if (r + 2 < 8 && b[r + 1] && b[r + 1][c] && b[r + 1][c].color === col && b[r + 2] && b[r + 2][c] && b[r + 2][c].color === col) {
        let e2 = r + 2;
        while (e2 + 1 < 8 && b[e2 + 1] && b[e2 + 1][c] && b[e2 + 1][c].color === col) e2++;
        for (let j = r; j <= e2; j++) matches.push([j, c]);
      }
    }
  }
  const seen = {};
  return matches.filter((m) => {
    const k = m[0] + "," + m[1];
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });
}

let particleId = 0;

// ─── Tienda: items disponibles ───
const SHOP_ITEMS = [
  {
    id: "chocolate",
    name: "Chocolate 🍫",
    desc: "Aparece un chocolate en el tablero. Combiná 2 para explotar todo.",
    price: 0.99,
    paypal: "paypal.me/AnthonyBonatti/0.99",
  },
  {
    id: "mega_bomb",
    name: "Mega Bomba 💣",
    desc: "Elimina todo el tablero al instante. +500 pts.",
    price: 0.49,
    paypal: "paypal.me/AnthonyBonatti/0.49",
  },
  {
    id: "color_bomb",
    name: "Bomba de Color ★",
    desc: "Elimina todos los caramelos de un color.",
    price: 0.49,
    paypal: "paypal.me/AnthonyBonatti/0.49",
  },
  {
    id: "double_score",
    name: "Doble Puntos ✨",
    desc: "Puntaje x2 durante 30 segundos.",
    price: 0.99,
    paypal: "paypal.me/AnthonyBonatti/0.99",
  },
  {
    id: "wrapped",
    name: "Wrapped 🎁",
    desc: "Elimina un área 3x3 alrededor del caramelo.",
    price: 0.49,
    paypal: "paypal.me/AnthonyBonatti/0.49",
  },
];

// Lee el inventario desde localStorage
function loadInventory() {
  try {
    const data = JSON.parse(localStorage.getItem("candy_inventory"));
    return data || {};
  } catch { return {} }
}

// Historial de compras
function loadPurchases() {
  try {
    return JSON.parse(localStorage.getItem("candy_purchases")) || [];
  } catch { return [] }
}

function savePurchases(purchases) {
  localStorage.setItem("candy_purchases", JSON.stringify(purchases));
}

// Puntuaciones altas por nivel
function loadHighScores() {
  try {
    return JSON.parse(localStorage.getItem("candy_highscores")) || {};
  } catch { return {} }
}

function saveHighScores(scores) {
  localStorage.setItem("candy_highscores", JSON.stringify(scores));
}

function App() {
  // ─── Estado del juego ───
  const [board, setBoard] = useState(createBoard);
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [targetScore, setTargetScore] = useState(() => getTarget(1));
  const [dragging, setDragging] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [removing, setRemoving] = useState([]);
  const [falling, setFalling] = useState([]);
  const [combo, setCombo] = useState(0);
  const [floatTexts, setFloatTexts] = useState([]);
  const [screenShake, setScreenShake] = useState(false);
  const [invalidSwap, setInvalidSwap] = useState(null);
  const [explosion, setExplosion] = useState(null);
  const [smokeParticles, setSmokeParticles] = useState([]);
  const [shopOpen, setShopOpen] = useState(false);
  const [inventory, setInventory] = useState(loadInventory);
  const [doubleScore, setDoubleScore] = useState(false);
  const [purchases, setPurchases] = useState(loadPurchases);
  const [highScores, setHighScores] = useState(loadHighScores);
  const [wasmReady, setWasmReady] = useState(false);
  const pendingRef = useRef(null);
  const audioCtxRef = useRef(null);
  const gameRef = useRef(null);
  const wasmReadyRef = useRef(false);
  const doubleScoreRef = useRef(false);

  // ─── Inventario ───
  function saveInventory(inv) {
    setInventory(inv);
    localStorage.setItem("candy_inventory", JSON.stringify(inv));
  }

  function grantItem(itemId) {
    pendingRef.current = null;
    setInventory((prev) => {
      const inv = { ...prev };
      inv[itemId] = (inv[itemId] || 0) + 1;
      localStorage.setItem("candy_inventory", JSON.stringify(inv));
      return inv;
    });
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (item) {
      setPurchases((prev) => {
        const p = [...prev, { itemId, name: item.name, price: item.price, date: Date.now() }];
        savePurchases(p);
        return p;
      });
    }
    addFloat(4, 4, "¡Comprado! 🎉", "#2ed573");
  }

  function buyItem(itemId) {
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item) return;
    pendingRef.current = itemId;
    setShopOpen(false);
    addFloat(4, 4, "Abriendo PayPal...", "#feca57");
    setTimeout(() => {
      if (pendingRef.current === itemId) {
        grantItem(itemId);
      }
    }, 30000);
  }

  useEffect(() => {
    function handleVisibility() {
      if (!document.hidden && pendingRef.current) {
        grantItem(pendingRef.current);
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  function useItem(itemId) {
    const inv = { ...inventory };
    if (!inv[itemId] || inv[itemId] <= 0) return false;
    inv[itemId]--;
    saveInventory(inv);
    return true;
  }

  // ─── WASM ───
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        await initWasm();
        if (cancelled) return;
        const g = new Game();
        gameRef.current = g;
        wasmReadyRef.current = true;
        setWasmReady(true);
      } catch (e) {
        console.warn("WASM no disponible, usando JS fallback", e);
      }
    }
    init();
    return () => { cancelled = true; };
  }, []);

  function syncBoardToWasm(b) {
    const g = gameRef.current;
    if (!g) return;
    const flat = new Uint32Array(64);
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++)
        flat[r * 8 + c] = (b[r] && b[r][c]) ? b[r][c].color : 99;
    g.set_board(flat);
  }

  // ─── Audio ───
  function initAudio() {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) audioCtxRef.current.close();
    };
  }, []);

  // ─── Efectos de sonido ───
  function playSfx(freq, dur, type, vol) {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime((vol || 0.15) * 0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  function playSwapSound() { playSfx(520, 0.08, "sine", 0.1); }
  function playMatchSound(c) { const base = 440 + Math.min(c || 1, 5) * 60; playSfx(base, 0.12, "sine", 0.12); setTimeout(() => playSfx(base * 1.25, 0.1, "sine", 0.1), 60); }
  function playComboSound(l) { const notes = [523, 659, 784, 1047]; playSfx(notes[Math.min(l, notes.length) - 1], 0.15, "triangle", 0.15); }
  function playExplosionSound() { playSfx(80, 0.5, "sawtooth", 0.25); setTimeout(() => playSfx(60, 0.4, "sawtooth", 0.2), 100); setTimeout(() => playSfx(40, 0.6, "sawtooth", 0.15), 200); }

  // ─── Texto flotante ───
  function addFloat(r, c, txt, clr) {
    const id = Date.now() + Math.random();
    setFloatTexts((p) => p.concat([{ id, r, c, text: txt, color: clr || "#fff" }]));
    setTimeout(() => { setFloatTexts((p) => p.filter((t) => t.id !== id)); }, 800);
  }

  // ─── Explosión de chocolate ───
  function startChocolateExplosion(r, c) {
    if (explosion || removing.length || falling.length) return;
    initAudio();
    playExplosionSound();
    setScreenShake(true);
    setExplosion({ r, c, phase: "blast" });

    const baseParticles = [];
    for (let i = 0; i < 25; i++) {
      const angle = Math.random() * 360;
      const dist = 10 + Math.random() * 40;
      baseParticles.push({
        id: ++particleId, x: 50 + Math.cos((angle * Math.PI) / 180) * dist,
        y: 50 + Math.sin((angle * Math.PI) / 180) * dist,
        size: 15 + Math.random() * 35, delay: Math.random() * 0.15,
        dur: 0.6 + Math.random() * 0.4, opacity: 0.3 + Math.random() * 0.4,
      });
    }
    setSmokeParticles(baseParticles);

    setTimeout(() => {
      setExplosion({ r, c, phase: "clear" });
      const pts = Math.floor(1000 * (1 + (level - 1) * 0.15)) * (doubleScoreRef.current ? 2 : 1);
      setScore((s) => s + pts);
      addFloat(r, c, "🍫 " + pts + "pts!", "#8B4513");
      setBoard((prev) => prev.map((r) => r.map(() => null)));
      const moreSmoke = [];
      for (let i = 0; i < 40; i++) {
        moreSmoke.push({
          id: ++particleId, x: Math.random() * 110 - 5, y: Math.random() * 110 - 5,
          size: 25 + Math.random() * 60, delay: Math.random() * 0.5,
          dur: 1.0 + Math.random() * 0.8, opacity: 0.15 + Math.random() * 0.35,
        });
      }
      setSmokeParticles((prev) => [...prev, ...moreSmoke]);
    }, 550);

    setTimeout(() => {
      setScreenShake(false);
      setExplosion(null);
      setSmokeParticles([]);
      const newBoard = createBoard();
      const fc = [];
      for (let ci = 0; ci < 8; ci++)
        for (let ri = 0; ri < 8; ri++) fc.push([ri, ci]);
      setBoard(newBoard);
      setFalling(fc);
      setTimeout(() => setFalling([]), 350);
    }, 1400);
  }

  // ─── Powerups ───
  function activatePowerup(b, r, c, pu) {
    const nb = b.map((row) => row.map((cl) => (cl ? { ...cl } : null)));
    if (pu === "striped_h") {
      for (let i = 0; i < 8; i++) nb[r][i] = null;
      addFloat(r, c, "Linea H!", "#ff0");
    } else if (pu === "striped_v") {
      for (let i = 0; i < 8; i++) nb[i][c] = null;
      addFloat(r, c, "Linea V!", "#ff0");
    } else if (pu === "wrapped") {
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) nb[nr][nc] = null;
        }
      addFloat(r, c, "Boom!", "#f0f");
    } else if (pu === "color_bomb") {
      const cl = nb[r][c] ? nb[r][c].color : null;
      if (cl !== null)
        for (let r2 = 0; r2 < 8; r2++)
          for (let c2 = 0; c2 < 8; c2++)
            if (nb[r2][c2] && nb[r2][c2].color === cl) nb[r2][c2] = null;
      addFloat(r, c, "BOMB!", "#f00");
    } else if (pu === "mega_bomb") {
      for (let r3 = 0; r3 < 8; r3++)
        for (let c3 = 0; c3 < 8; c3++) nb[r3][c3] = null;
      addFloat(r, c, "MEGA!", "#ff0");
    }
    return nb;
  }

  // ─── Usar powerup comprado ───
  function usePurchasedPowerup(pu) {
    if (removing.length || falling.length || explosion) return;
    if (!useItem(pu)) return;
    initAudio();

    if (pu === "chocolate") {
      let r, c;
      do {
        r = Math.floor(Math.random() * 8);
        c = Math.floor(Math.random() * 8);
      } while (board[r][c] && board[r][c].powerup === "chocolate");
      const nb = board.map((row) => row.map((cl) => (cl ? { ...cl } : null)));
      nb[r][c] = { color: 6, powerup: "chocolate" };
      setBoard(nb);
      addFloat(r, c, "🍫 Chocolate!", "#8B4513");
    } else if (pu === "double_score") {
      setDoubleScore(true);
      doubleScoreRef.current = true;
      addFloat(4, 4, "✨ PUNTAJE DOBLE 30s!", "#ffd32a");
      setTimeout(() => {
        setDoubleScore(false);
        doubleScoreRef.current = false;
        addFloat(4, 4, "✨ Tiempo terminado", "#ff6b81");
      }, 30000);
    } else if (pu === "mega_bomb") {
      const nb = board.map((row) => row.map((cl) => (cl ? { ...cl } : null)));
      for (let r3 = 0; r3 < 8; r3++)
        for (let c3 = 0; c3 < 8; c3++) nb[r3][c3] = null;
      const pts = Math.floor(500 * (1 + (level - 1) * 0.15)) * (doubleScoreRef.current ? 2 : 1);
      setScore((s) => s + pts);
      setBoard(nb);
      setRemoving(board.map((_, r) => board[r].map((__, c) => [r, c])).flat());
      setTimeout(() => {
        setRemoving([]);
        const newBoard = createBoard();
        const fc = [];
        for (let ci = 0; ci < 8; ci++)
          for (let ri = 0; ri < 8; ri++) fc.push([ri, ci]);
        setBoard(newBoard);
        setFalling(fc);
        setTimeout(() => setFalling([]), 350);
      }, 400);
      addFloat(4, 4, "💣 Mega Bomba!", "#f00");
    } else if (pu === "color_bomb") {
      if (dragging) {
        const candy = board[dragging.r] && board[dragging.r][dragging.c];
        if (candy) {
          const nb = board.map((row) => row.map((cl) => (cl ? { ...cl } : null)));
          const cl = candy.color;
          for (let r2 = 0; r2 < 8; r2++)
            for (let c2 = 0; c2 < 8; c2++)
              if (nb[r2][c2] && nb[r2][c2].color === cl) nb[r2][c2] = null;
          setBoard(nb);
          setTimeout(() => {
            const matches = [];
            for (let r = 0; r < 8; r++)
              for (let c = 0; c < 8; c++) if (!nb[r][c]) matches.push([r, c]);
            setRemoving(matches);
            setTimeout(() => {
              processMatches(nb, 0);
            }, 300);
          }, 100);
          addFloat(dragging.r, dragging.c, "★ Bomba!", "#ffd32a");
        }
      } else {
        addFloat(4, 4, "★ Seleccioná un caramelo primero", "#fff");
        saveInventory({ ...inventory, [pu]: (inventory[pu] || 0) + 1 });
      }
    } else if (pu === "wrapped") {
      if (dragging) {
        const nb = board.map((row) => row.map((cl) => (cl ? { ...cl } : null)));
        const r = dragging.r, c = dragging.c;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) nb[nr][nc] = null;
          }
        setBoard(nb);
        setTimeout(() => {
          const matches = [];
          for (let rr = 0; rr < 8; rr++)
            for (let cc = 0; cc < 8; cc++) if (!nb[rr][cc]) matches.push([rr, cc]);
          setRemoving(matches);
          setTimeout(() => processMatches(nb, 0), 300);
        }, 100);
        addFloat(dragging.r, dragging.c, "🎁 Wrapped!", "#ff0");
      } else {
        addFloat(4, 4, "🎁 Seleccioná un caramelo primero", "#fff");
        saveInventory({ ...inventory, [pu]: (inventory[pu] || 0) + 1 });
      }
    }
  }

  // ─── Procesar matches ───
  const processMatches = useCallback(
    function processMatches(cb, cc = 0) {
      const matches = findMatches(cb);
      if (!matches.length) { setCombo(0); return false; }

      const chocoMatch = matches.find((m) => {
        const c = cb[m[0]] && cb[m[0]][m[1]];
        return c && c.powerup === "chocolate";
      });
      if (chocoMatch) {
        startChocolateExplosion(chocoMatch[0], chocoMatch[1]);
        return true;
      }

      const nc = cc + 1;
      setCombo(nc);
      if (nc > 1) playComboSound(nc);
      else playMatchSound(nc);

      const mult = Math.min(nc, 5);
      const diffMult = 1 + (level - 1) * 0.15;
      const pts = Math.floor(matches.length * 10 * mult * diffMult) * (doubleScoreRef.current ? 2 : 1);
      setScore((s) => s + pts);

      const mid = matches[Math.floor(matches.length / 2)];
      addFloat(mid[0], mid[1], "+" + pts, nc > 1 ? "#feca57" : "#fff");

      if (nc > 1) { setScreenShake(true); setTimeout(() => { setScreenShake(false); }, 200); }

      setRemoving(matches);

      setTimeout(() => {
        let nb = cb.map((r) => r.map((c) => (c ? { ...c } : null)));
        const ml = {};
        matches.forEach((m) => { const key = m[0] + "," + m[1]; ml[key] = (ml[key] || 0) + 1; });

        const pwCells = [];
        matches.forEach((m) => {
          const r = m[0], c = m[1];
          const candy = nb[r][c];
          if (!candy) return;
          const len = ml[r + "," + c] || 0;
          if (nc >= 2 && Math.random() < 0.15) {
            nb[r][c] = { color: 6, powerup: "chocolate" };
          } else if (nc >= 3 && len >= 3) {
            nb[r][c] = { color: candy.color, powerup: "mega_bomb" };
            pwCells.push([r, c, "mega_bomb"]);
          } else if (len >= 5) {
            nb[r][c] = { color: candy.color, powerup: "color_bomb" };
            pwCells.push([r, c, "color_bomb"]);
          } else if (len >= 4) {
            const isH = matches.filter((m2) => m2[0] === r).length > 2;
            const pu = isH ? "striped_h" : "striped_v";
            nb[r][c] = { color: candy.color, powerup: pu };
            pwCells.push([r, c, pu]);
          } else {
            nb[r][c] = null;
          }
        });

        pwCells.forEach((pw) => { nb = activatePowerup(nb, pw[0], pw[1], pw[2]); });

        const fallCells = [];
        for (let ci = 0; ci < 8; ci++) {
          let wr = 7;
          for (let ri = 7; ri >= 0; ri--) {
            if (nb[ri][ci] !== null) {
              nb[wr][ci] = nb[ri][ci];
              if (wr !== ri) { nb[ri][ci] = null; fallCells.push([wr, ci]); }
              wr--;
            }
          }
          for (let ri2 = wr; ri2 >= 0; ri2--) {
            nb[ri2][ci] = createCandy(level);
            fallCells.push([ri2, ci]);
          }
        }

        setBoard(nb);
        setRemoving([]);
        setFalling(fallCells);

        if (score + pts >= targetScore) {
          setTimeout(() => {
            const nl = level + 1;
            setLevel(nl);
            setTargetScore(getTarget(nl));
            setScore(0);
            setCombo(0);
          }, 600);
        }

        setTimeout(() => {
          setFalling([]);
          processMatches(nb, nc);
        }, 300);
      }, 300);
      return true;
    },
    [score, level, targetScore],
  );

  // ─── Interacción del usuario ───
  function onDown(r, c) {
    if (removing.length || falling.length || explosion) return;
    setDragging({ r, c });
  }

  function onEnter(r, c) {
    if (!dragging) return;
    if (Math.abs(dragging.r - r) + Math.abs(dragging.c - c) === 1) setDragOver({ r, c });
  }

  function onUp() {
    if (dragging && dragOver) {
      const r1 = dragging.r, c1 = dragging.c, r2 = dragOver.r, c2 = dragOver.c;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1) {
        initAudio();
        playSwapSound();
        const c1p = board[r1][c1], c2p = board[r2][c2];

        if (c1p && c1p.powerup === "chocolate" && c2p && c2p.powerup === "chocolate") {
          startChocolateExplosion(r1, c1);
        } else {
          const nb = swapBoard(board, r1, c1, r2, c2);

          // Validar con WASM si está disponible
          let hasMatch;
          if (wasmReadyRef.current && gameRef.current) {
            syncBoardToWasm(board);
            hasMatch = gameRef.current.swap(r1, c1, r2, c2);
          } else {
            const m = findMatches(nb);
            hasMatch = m.length > 0;
          }

          if (hasMatch) { playMatchSound(1); processMatches(nb, 0); }
          else if (c1p && c1p.powerup && c2p && c2p.powerup) {
            let b2 = nb.map((r) => r.map((c) => (c ? { ...c } : null)));
            b2 = activatePowerup(b2, r1, c1, c1p.powerup);
            b2 = activatePowerup(b2, r2, c2, c2p.powerup);
            processMatches(b2, 0);
          } else if (c1p && c1p.powerup) {
            let b3 = nb.map((r) => r.map((c) => (c ? { ...c } : null)));
            b3 = activatePowerup(b3, r1, c1, c1p.powerup);
            processMatches(b3, 0);
          } else if (c2p && c2p.powerup) {
            let b4 = nb.map((r) => r.map((c) => (c ? { ...c } : null)));
            b4 = activatePowerup(b4, r2, c2, c2p.powerup);
            processMatches(b4, 0);
          } else {
            setInvalidSwap({ r1, c1, r2, c2 });
            setTimeout(() => { setInvalidSwap(null); }, 300);
          }
        }
      }
    }
    setDragging(null);
    setDragOver(null);
  }

  function handleTouchStart(r, c, e) { e.preventDefault(); onDown(r, c); }
  function handleTouchMove(e) {
    e.preventDefault();
    if (!dragging) return;
    const el = document.elementFromPoint(e.touches[0].clientX, e.touches[0].clientY);
    const candyEl = el ? el.closest(".candy") : null;
    if (candyEl && candyEl.dataset) {
      const rr = parseInt(candyEl.dataset.row);
      const cc = parseInt(candyEl.dataset.col);
      if (!isNaN(rr) && !isNaN(cc)) onEnter(rr, cc);
    }
  }
  function handleTouchEnd(e) { e.preventDefault(); onUp(); }

  function restart() {
    setBoard(createBoard());
    setScore(0); setLevel(1); setTargetScore(getTarget(1));
    setCombo(0); setRemoving([]); setFalling([]); setFloatTexts([]);
    setExplosion(null); setSmokeParticles([]);
  }

  function getClass(r, c, candy) {
    let cls = "candy";
    if (candy) cls += " has-candy";
    if (candy && candy.powerup === "chocolate") cls += " chocolate";
    if (dragging && dragging.r === r && dragging.c === c) cls += " dragging";
    if (dragOver && dragOver.r === r && dragOver.c === c) cls += " drag-over";
    if (removing.some((m) => m[0] === r && m[1] === c)) cls += " removing";
    if (falling.some((f) => f[0] === r && f[1] === c)) cls += " falling";
    if (invalidSwap && ((invalidSwap.r1 === r && invalidSwap.c1 === c) || (invalidSwap.r2 === r && invalidSwap.c2 === c))) cls += " invalid-swap";
    return cls;
  }

  // Activa los anuncios de AdSense al montar el componente
  useEffect(() => {
    try { if (window.adsbygoogle) { window.adsbygoogle.push({}); } } catch (e) {}
  }, []);

  // Guarda puntuación más alta por nivel
  useEffect(() => {
    if (score > (highScores["lvl_" + level] || 0)) {
      const hs = { ...highScores, ["lvl_" + level]: score };
      setHighScores(hs);
      saveHighScores(hs);
    }
  }, [score, level]);

  const progressWidth = Math.min(100, (score / targetScore) * 100);
  const blastX = explosion ? ((explosion.c + 0.5) / 8) * 100 : 50;
  const blastY = explosion ? ((explosion.r + 0.5) / 8) * 100 : 50;

  const totalItems = Object.values(inventory).reduce((a, b) => a + b, 0);

  return (
    <div className={"container" + (screenShake ? " shake" : "")} onClick={initAudio}>

      {/* Anuncio superior */}
      <div className="ad-container">
        <ins className="adsbygoogle" style={{ display: "block" }}
          data-ad-client="ca-pub-9303555476328616" data-ad-slot="XXXXXXXXXX"
          data-ad-format="auto" data-full-width-responsive="true" />
      </div>

      <h1 className="title">🍬 Candy Crush 🍬</h1>

      <div className="game-info">
        <div className="info-row">
          <div className="info-box">Nivel {level}</div>
          {doubleScore && <span className="combo-badge">✨ Doble!</span>}
          <button className="restart-btn" onClick={restart}>Reiniciar</button>
        </div>
        <div className="info-box">
          {score} / {targetScore}
          <span className="difficulty">x{(1 + (level - 1) * 0.15).toFixed(1)}</span>
          {combo > 1 && <span className="combo-badge">Combo x{Math.min(combo, 5)}!</span>}
          {highScores["lvl_" + level] > 0 && <span className="highscore">🏆 {highScores["lvl_" + level]}</span>}
        </div>
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: progressWidth + "%" }} />
        </div>
        <div className="powerup-legend">
          <span>4 = rayado</span>
          <span>5 = bomba</span>
          <span>combo = chocolate 🍫</span>
        </div>
        {/* Botón tienda y powerups comprados */}
        <div className="shop-bar">
          <button className="shop-btn" onClick={() => setShopOpen(true)}>
            🛒 Tienda {totalItems > 0 && <span className="badge">{totalItems}</span>}
          </button>
          {inventory.chocolate > 0 && (
            <button className="pw-use-btn" onClick={() => usePurchasedPowerup("chocolate")}>
              🍫 x{inventory.chocolate}
            </button>
          )}
          {inventory.mega_bomb > 0 && (
            <button className="pw-use-btn" onClick={() => usePurchasedPowerup("mega_bomb")}>
              💣 x{inventory.mega_bomb}
            </button>
          )}
          {inventory.color_bomb > 0 && (
            <button className="pw-use-btn" onClick={() => usePurchasedPowerup("color_bomb")}>
              ★ x{inventory.color_bomb}
            </button>
          )}
          {inventory.double_score > 0 && !doubleScore && (
            <button className="pw-use-btn" onClick={() => usePurchasedPowerup("double_score")}>
              ✨ x{inventory.double_score}
            </button>
          )}
          {inventory.wrapped > 0 && (
            <button className="pw-use-btn" onClick={() => usePurchasedPowerup("wrapped")}>
              🎁 x{inventory.wrapped}
            </button>
          )}
        </div>
      </div>

      {/* Tablero */}
      <div className="board-container">
        <div className="board" onMouseUp={onUp} onMouseLeave={onUp}
          onTouchStart={(e) => {
            const el = e.target.closest(".candy");
            if (el && el.dataset) handleTouchStart(parseInt(el.dataset.row), parseInt(el.dataset.col), e);
          }}
          onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}
        >
          {board.map((row, r) =>
            row.map((candy, c) => (
              <div key={r + "-" + c} className={getClass(r, c, candy)}
                data-row={r} data-col={c}
                onMouseDown={() => onDown(r, c)} onMouseEnter={() => onEnter(r, c)}
              >
                {candy && candy.powerup === "chocolate" ? (
                  <svg viewBox="0 0 24 24" className="chocolate-svg">
                    <rect x="2" y="2" width="20" height="20" rx="3" fill="#8B4513"/>
                    <rect x="2" y="2" width="20" height="20" rx="3" fill="url(#chocGrad)" opacity="0.6"/>
                    <line x1="2" y1="8" x2="22" y2="8" stroke="#5C2E0A" strokeWidth="1"/>
                    <line x1="2" y1="14" x2="22" y2="14" stroke="#5C2E0A" strokeWidth="1"/>
                    <line x1="8" y1="2" x2="8" y2="22" stroke="#5C2E0A" strokeWidth="1"/>
                    <line x1="14" y1="2" x2="14" y2="22" stroke="#5C2E0A" strokeWidth="1"/>
                  </svg>
                ) : (candy && CANDY_SVGS[candy.color])}
                {candy && candy.powerup === "striped_h" && <div className="pw striped-h" />}
                {candy && candy.powerup === "striped_v" && <div className="pw striped-v" />}
                {candy && candy.powerup === "wrapped" && <div className="pw wrapped" />}
                {candy && candy.powerup === "color_bomb" && <div className="pw bomb">★</div>}
                {candy && candy.powerup === "mega_bomb" && <div className="pw mega-bomb">💣</div>}
                {floatTexts.filter((t) => t.r === r && t.c === c).map((t) => (
                  <div key={t.id} className="float-text" style={{ color: t.color }}>{t.text}</div>
                ))}
              </div>
            )),
          )}
        </div>

        {explosion && (
          <div className="explosion-overlay">
            {explosion.phase === "blast" && (
              <>
                <div className="flash-overlay" />
                <div className="blast-wave" style={{ left: blastX + "%", top: blastY + "%" }} />
                <div className="blast-wave blast-wave-2" style={{ left: blastX + "%", top: blastY + "%" }} />
                <div className="blast-ring" style={{ left: blastX + "%", top: blastY + "%" }} />
                {smokeParticles.map((p) => (
                  <div key={p.id} className="smoke-particle" style={{
                    left: p.x + "%", top: p.y + "%", width: p.size + "px", height: p.size + "px",
                    animationDelay: p.delay + "s", animationDuration: p.dur + "s", opacity: p.opacity,
                  }} />
                ))}
              </>
            )}
            {explosion.phase === "clear" && (
              <>
                <div className="flash-overlay flash-fade" />
                {smokeParticles.map((p) => (
                  <div key={p.id} className="smoke-particle smoke-rise" style={{
                    left: p.x + "%", top: p.y + "%", width: p.size + "px", height: p.size + "px",
                    animationDelay: p.delay + "s", animationDuration: p.dur + "s", opacity: p.opacity,
                  }} />
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Anuncio inferior */}
      <div className="ad-container">
        <ins className="adsbygoogle" style={{ display: "block" }}
          data-ad-client="ca-pub-9303555476328616" data-ad-slot="XXXXXXXXXX"
          data-ad-format="auto" data-full-width-responsive="true" />
      </div>

      {/* Botón donación flotante */}
      <a href="https://paypal.me/AnthonyBonatti" target="_blank" rel="noopener noreferrer"
        className="donate-btn" title="Invítame un café ☕">
        ☕
      </a>

      {/* Modal de tienda */}
      {shopOpen && (
        <div className="modal-overlay" onClick={() => setShopOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">🛒 Tienda</h2>
            <p className="modal-sub">Comprá powerups para ayudarte en el juego</p>
            {purchases.length > 0 && (
              <p className="purchase-count">Compraste {purchases.length} item(s) — Total: ${purchases.reduce((s, p) => s + p.price, 0).toFixed(2)}</p>
            )}
            <div className="shop-items">
              {SHOP_ITEMS.map((item) => (
                <div key={item.id} className="shop-item">
                  <div className="shop-item-info">
                    <strong>{item.name}</strong>
                    <p>{item.desc}</p>
                  </div>
                  <div className="shop-item-actions">
                    <span className="shop-price">${item.price.toFixed(2)}</span>
                    <a href={"https://" + item.paypal + "?return=" + encodeURIComponent(window.location.origin)}
                      target="_blank" rel="noopener noreferrer"
                      className="shop-buy-btn"
                      onClick={() => buyItem(item.id)}
                    >Comprar</a>
                  </div>
                </div>
              ))}
            </div>
            <div className="donate-section">
              <p>¿No necesitás powerups? Apoyá el proyecto igual 🫶</p>
              <a href="https://paypal.me/AnthonyBonatti" target="_blank" rel="noopener noreferrer"
                className="donate-link">☕ Donar</a>
            </div>
            <button className="modal-close" onClick={() => setShopOpen(false)}>Cerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
