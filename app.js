const STORAGE_KEY = "msb-auction-v1";

const ui = {
  leagueId: LEAGUES[0].id,
  view: "board",
  filter: "all",
  sort: "sheet",
  query: "",
  activeManager: {},
  biddingPlayer: null,
};

const $ = (sel) => document.querySelector(sel);

function emptyBids() {
  return Object.fromEntries(PLAYERS.map((player) => [player.id, { bid: 0, bidder: null }]));
}

function defaultState() {
  const leagues = {};
  for (const league of LEAGUES) {
    leagues[league.id] = {
      teams: Object.fromEntries(league.managers.map((manager) => [manager.id, manager.team])),
      bids: emptyBids(),
      history: [],
    };
  }
  return { leagues };
}

function loadState() {
  const fresh = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!saved?.leagues) return fresh;
    for (const league of LEAGUES) {
      const incoming = saved.leagues[league.id];
      if (!incoming) continue;
      fresh.leagues[league.id].teams = { ...fresh.leagues[league.id].teams, ...incoming.teams };
      fresh.leagues[league.id].history = Array.isArray(incoming.history) ? incoming.history.slice(-40) : [];
      for (const player of PLAYERS) {
        const bid = incoming.bids?.[player.id];
        if (!bid) continue;
        const bidder = league.managers.some((manager) => manager.id === bid.bidder) ? bid.bidder : null;
        const amount = Number(bid.bid);
        fresh.leagues[league.id].bids[player.id] = {
          bid: bidder && Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0,
          bidder: bidder && amount > 0 ? bidder : null,
        };
      }
    }
  } catch {
    return fresh;
  }
  return fresh;
}

let state = loadState();

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function leagueDef() {
  return LEAGUES.find((league) => league.id === ui.leagueId);
}

function leagueState() {
  return state.leagues[ui.leagueId];
}

function managerById(id) {
  return leagueDef().managers.find((manager) => manager.id === id);
}

function playerById(id) {
  return PLAYERS.find((player) => player.id === id);
}

function remaining(managerId, league = leagueState()) {
  const spent = Object.values(league.bids).reduce((sum, entry) => {
    return entry.bidder === managerId ? sum + entry.bid : sum;
  }, 0);
  return BUDGET - spent;
}

function rosterOf(managerId, league = leagueState()) {
  return PLAYERS.filter((player) => league.bids[player.id].bidder === managerId);
}

function maxAffordable(managerId, playerId) {
  const current = leagueState().bids[playerId];
  const credit = current.bidder === managerId ? current.bid : 0;
  return remaining(managerId) + credit;
}

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2600);
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
}

function portrait(player, className) {
  const img = el("img", { src: player.image, alt: "" });
  img.addEventListener("error", () => {
    const fallback = el("span", { class: className || "monogram" }, [player.name.slice(0, 1)]);
    img.replaceWith(fallback);
  });
  return img;
}

function renderTabs() {
  const nav = $("#league-tabs");
  nav.replaceChildren(
    ...LEAGUES.map((league) =>
      el("button", {
        type: "button",
        role: "tab",
        "aria-selected": league.id === ui.leagueId ? "true" : "false",
        onclick: () => {
          ui.leagueId = league.id;
          render();
        },
      }, [league.label])
    )
  );
}

function renderManagers() {
  const league = leagueDef();
  const data = leagueState();
  const active = ui.activeManager[league.id] || league.managers[0].id;
  ui.activeManager[league.id] = active;
  $("#managers").replaceChildren(
    ...league.managers.map((manager) => {
      const left = remaining(manager.id, data);
      const count = rosterOf(manager.id, data).length;
      return el("button", {
        type: "button",
        class: `manager${manager.id === active ? " active" : ""}${left <= 0 ? " broke" : ""}`,
        onclick: () => {
          ui.activeManager[league.id] = manager.id;
          renderManagers();
          if (ui.view === "board") renderStage();
        },
      }, [
        el("div", { class: "who" }, [
          el("span", { class: "swatch", style: `background:${manager.color}` }),
          manager.name,
        ]),
        el("div", { class: "team" }, [data.teams[manager.id] || manager.team]),
        el("div", { class: "money" }, [`$${left}`]),
        el("div", { class: "meta" }, [`${count} player${count === 1 ? "" : "s"}`]),
      ]);
    })
  );
}

function visiblePlayers() {
  const data = leagueState();
  const query = ui.query.trim().toLowerCase();
  let list = PLAYERS.filter((player) => {
    const entry = data.bids[player.id];
    const held = Boolean(entry.bidder);
    if (ui.filter === "open" && held) return false;
    if (ui.filter === "held" && !held) return false;
    if (!query) return true;
    return `${player.name} ${player.code}`.toLowerCase().includes(query);
  });
  if (ui.sort === "name") list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  if (ui.sort === "bid") {
    list = [...list].sort((a, b) => data.bids[b.id].bid - data.bids[a.id].bid || a.name.localeCompare(b.name));
  }
  return list;
}

function renderBoard() {
  const data = leagueState();
  const players = visiblePlayers();
  const held = PLAYERS.filter((player) => data.bids[player.id].bidder).length;
  $("#tally").textContent = `${held} held · ${PLAYERS.length - held} open · ${PLAYERS.length} players`;
  if (!players.length) {
    $("#stage").replaceChildren(el("p", { class: "empty" }, ["No players match that search."]));
    return;
  }
  $("#stage").replaceChildren(
    el("div", { class: "board" }, players.map((player) => {
      const entry = data.bids[player.id];
      const holder = entry.bidder ? managerById(entry.bidder) : null;
      const patch = PATCHES[player.id];
      return el("button", {
        type: "button",
        class: "player",
        onclick: () => openBid(player.id),
      }, [
        el("div", { class: "photo" }, [
          patch ? el("span", { class: "badge" }, ["Patch"]) : null,
          portrait(player),
        ].filter(Boolean)),
        el("div", { class: "plate" }, [
          el("h3", {}, [player.name]),
          el("p", { class: "code" }, [player.code]),
          el("div", { class: "bidline" }, [
            el("strong", {}, [entry.bid ? `$${entry.bid}` : "$—"]),
            holder
              ? el("span", { class: "holder", style: `color:${holder.color}` }, [holder.name])
              : el("span", { class: "holder open-tag" }, ["Open"]),
          ]),
        ]),
      ]);
    }))
  );
}

function renderRosters() {
  const league = leagueDef();
  const data = leagueState();
  const held = PLAYERS.filter((player) => data.bids[player.id].bidder).length;
  $("#tally").textContent = `${held} held across ${league.managers.length} teams`;
  $("#stage").replaceChildren(
    el("div", { class: "rosters" }, league.managers.map((manager) => {
      const roster = rosterOf(manager.id, data).sort((a, b) => data.bids[b.id].bid - data.bids[a.id].bid);
      const input = el("input", {
        class: "team-edit",
        value: data.teams[manager.id],
        "aria-label": `${manager.name} team name`,
      });
      input.addEventListener("change", () => {
        const name = input.value.trim();
        data.teams[manager.id] = name || manager.team;
        save();
        renderManagers();
        renderRosters();
      });
      return el("article", { class: "roster", style: `border-top-color:${manager.color}` }, [
        el("header", {}, [
          el("div", {}, [
            el("p", { class: "eyebrow" }, [manager.name]),
            el("h3", {}, [`$${remaining(manager.id, data)} left`]),
          ]),
          el("span", { class: "meta" }, [`${roster.length}`]),
        ]),
        input,
        roster.length
          ? el("ol", {}, roster.map((player) =>
              el("li", {}, [
                portrait(player, "mini-fallback"),
                el("span", { class: "who-name" }, [player.name]),
                el("span", { class: "price" }, [`$${data.bids[player.id].bid}`]),
              ])
            ))
          : el("p", { class: "empty-roster" }, ["No players yet."]),
      ]);
    }))
  );
}

function renderNotes() {
  const notes = PLAYERS.filter((player) => PATCHES[player.id]);
  $("#tally").textContent = `${notes.length} balance changes`;
  $("#stage").replaceChildren(
    el("div", { class: "notes" }, notes.map((player) =>
      el("button", {
        type: "button",
        class: "note",
        onclick: () => {
          ui.view = "board";
          ui.filter = "all";
          ui.query = player.name;
          $("#search").value = player.name;
          render();
        },
      }, [
        portrait(player, "mini-fallback"),
        el("span", {}, [el("strong", {}, [player.name]), PATCHES[player.id]]),
      ])
    ))
  );
}

function renderStage() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.setAttribute("aria-selected", button.dataset.view === ui.view ? "true" : "false");
  });
  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.setAttribute("aria-selected", button.dataset.filter === ui.filter ? "true" : "false");
  });
  if (ui.view === "rosters") renderRosters();
  else if (ui.view === "notes") renderNotes();
  else renderBoard();
}

function render() {
  renderTabs();
  renderManagers();
  renderStage();
  $("#undo-btn").disabled = leagueState().history.length === 0;
}

function openBid(playerId) {
  ui.biddingPlayer = playerId;
  const player = playerById(playerId);
  const entry = leagueState().bids[playerId];
  const dialog = $("#bid-dialog");
  $("#dialog-photo").src = player.image;
  $("#dialog-photo").alt = "";
  $("#dialog-code").textContent = player.code;
  $("#dialog-name").textContent = player.name;
  const patch = $("#dialog-patch");
  if (PATCHES[player.id]) {
    patch.hidden = false;
    patch.textContent = PATCHES[player.id];
  } else {
    patch.hidden = true;
    patch.textContent = "";
  }
  const holder = entry.bidder ? managerById(entry.bidder) : null;
  $("#dialog-status").textContent = holder ? `${holder.name} holds this player at $${entry.bid}.` : "Nobody has bid on this player yet.";
  const select = $("#dialog-bidder");
  const active = ui.activeManager[ui.leagueId];
  select.replaceChildren(
    ...leagueDef().managers.map((manager) => {
      const option = el("option", { value: manager.id }, [`${manager.name} · $${remaining(manager.id)} left`]);
      if (manager.id === (holder?.id || active)) option.selected = true;
      return option;
    })
  );
  const floor = entry.bid > 0 ? entry.bid + 1 : 1;
  const amount = $("#dialog-amount");
  amount.min = String(floor);
  amount.value = String(floor);
  $("#dialog-clear").hidden = !entry.bidder;
  refreshBidHelp();
  dialog.showModal();
  amount.focus();
  amount.select();
}

function refreshBidHelp() {
  const playerId = ui.biddingPlayer;
  if (!playerId) return;
  const entry = leagueState().bids[playerId];
  const managerId = $("#dialog-bidder").value;
  const manager = managerById(managerId);
  const amount = Number($("#dialog-amount").value);
  const ceiling = maxAffordable(managerId, playerId);
  const help = $("#dialog-help");
  const submit = $("#dialog-submit");
  const floor = entry.bid > 0 ? entry.bid + 1 : 1;
  if (!Number.isInteger(amount) || amount < floor) {
    help.textContent = entry.bid ? `Bid at least $${floor}.` : "Opening bid is $1.";
    help.classList.add("warn");
    submit.disabled = true;
    return;
  }
  if (amount > ceiling) {
    help.textContent = `${manager.name} can spend $${ceiling} on this player.`;
    help.classList.add("warn");
    submit.disabled = true;
    return;
  }
  help.classList.remove("warn");
  const leftAfter = ceiling - amount;
  if (entry.bidder && entry.bidder !== managerId) {
    const previous = managerById(entry.bidder);
    help.textContent = `${previous.name} gets $${entry.bid} back. ${manager.name} would have $${leftAfter} left.`;
  } else if (entry.bidder === managerId) {
    help.textContent = `Raising your bid costs $${amount - entry.bid}. ${manager.name} would have $${leftAfter} left.`;
  } else {
    help.textContent = `${manager.name} would have $${leftAfter} left.`;
  }
  submit.disabled = false;
}

function placeBid(managerId, playerId, amount) {
  const data = leagueState();
  const entry = data.bids[playerId];
  const floor = entry.bid > 0 ? entry.bid + 1 : 1;
  if (!Number.isInteger(amount) || amount < floor || amount > maxAffordable(managerId, playerId)) return false;
  data.history.push({ playerId, bid: entry.bid, bidder: entry.bidder });
  if (data.history.length > 40) data.history.shift();
  entry.bid = amount;
  entry.bidder = managerId;
  ui.activeManager[ui.leagueId] = managerId;
  save();
  return true;
}

function undo() {
  const data = leagueState();
  const last = data.history.pop();
  if (!last) return;
  data.bids[last.playerId] = { bid: last.bid, bidder: last.bidder };
  save();
  const player = playerById(last.playerId);
  toast(last.bidder ? `${player.name} is back with ${managerById(last.bidder).name} at $${last.bid}.` : `${player.name} is open again.`);
  render();
}

function clearBid(playerId) {
  const data = leagueState();
  const entry = data.bids[playerId];
  if (!entry.bidder) return;
  data.history.push({ playerId, bid: entry.bid, bidder: entry.bidder });
  entry.bid = 0;
  entry.bidder = null;
  save();
}

function resetLeague() {
  const league = leagueDef();
  const ok = confirm(`Clear every bid in the ${league.label} league and put all $${BUDGET} budgets back?`);
  if (!ok) return;
  const data = leagueState();
  data.bids = emptyBids();
  data.history = [];
  save();
  toast(`${league.label} league reset.`);
  render();
}

function exportState() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = el("a", { href: url, download: "msb-auction-2027.json" });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function importState(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!parsed?.leagues) throw new Error("missing leagues");
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      state = loadState();
      toast("Auction file loaded.");
      render();
    } catch {
      toast("That file isn't an auction export.");
    }
  };
  reader.readAsText(file);
}

function bind() {
  $("#search").addEventListener("input", (event) => {
    ui.query = event.target.value;
    if (ui.view !== "board") ui.view = "board";
    renderStage();
  });
  $("#sort").addEventListener("change", (event) => {
    ui.sort = event.target.value;
    renderStage();
  });
  document.querySelector(".filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    ui.filter = button.dataset.filter;
    ui.view = "board";
    render();
  });
  document.querySelector(".views").addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) return;
    ui.view = button.dataset.view;
    render();
  });
  $("#undo-btn").addEventListener("click", undo);
  $("#reset-btn").addEventListener("click", resetLeague);
  $("#export-btn").addEventListener("click", exportState);
  $("#import-btn").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) importState(file);
  });
  $("#dialog-bidder").addEventListener("change", refreshBidHelp);
  $("#dialog-amount").addEventListener("input", refreshBidHelp);
  document.querySelector(".stepper").addEventListener("click", (event) => {
    const button = event.target.closest("[data-step]");
    if (!button) return;
    const input = $("#dialog-amount");
    const floor = Number(input.min);
    input.value = String(Math.max(floor, Number(input.value || floor) + Number(button.dataset.step)));
    refreshBidHelp();
  });
  $("#dialog-cancel").addEventListener("click", () => $("#bid-dialog").close());
  $("#dialog-clear").addEventListener("click", () => {
    const player = playerById(ui.biddingPlayer);
    if (!confirm(`Pull ${player.name} off the roster?`)) return;
    clearBid(player.id);
    $("#bid-dialog").close();
    toast(`${player.name} is open again.`);
    render();
  });
  $("#bid-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const player = playerById(ui.biddingPlayer);
    const managerId = $("#dialog-bidder").value;
    const amount = Number($("#dialog-amount").value);
    if (!placeBid(managerId, player.id, amount)) {
      refreshBidHelp();
      return;
    }
    $("#bid-dialog").close();
    const manager = managerById(managerId);
    toast(`${manager.name} bids $${amount} on ${player.name}. $${remaining(managerId)} left.`);
    render();
  });
}

bind();
render();
