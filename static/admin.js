const setupForm = document.getElementById("setup-form");
const addHomePlayerButton = document.getElementById("add-home-player");
const addAwayPlayerButton = document.getElementById("add-away-player");
const homePlayersList = document.getElementById("players-home-list");
const awayPlayersList = document.getElementById("players-away-list");
const updateRostersButton = document.getElementById("update-rosters");
const teamHomeInput = document.getElementById("team-home-input");
const teamAwayInput = document.getElementById("team-away-input");
const battingTeamSelect = document.getElementById("batting-team-select");
const startMatchButton = document.getElementById("start-match");

let ws;
let isConnecting = false;

function getSocketUrl() {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${window.location.host}/ws`;
}

function connect() {
    if (ws && ws.readyState === WebSocket.OPEN) {
        return;
    }
    if (isConnecting) {
        return;
    }
    isConnecting = true;
    ws = new WebSocket(getSocketUrl());

    ws.onopen = () => {
        isConnecting = false;
    };

    ws.onclose = () => {
        isConnecting = false;
        setTimeout(connect, 1500);
    };
}

function sendMessage(type, payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return;
    }
    ws.send(JSON.stringify({ type, payload }));
}

function createPlayerRow(listElement, value = "") {
    if (!listElement) return;
    const row = document.createElement("div");
    row.className = "player-row";

    const input = document.createElement("input");
    input.type = "text";
    input.value = value;
    input.placeholder = "Player name";
    input.setAttribute("data-player", "true");

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "ghost";
    removeButton.setAttribute("data-remove-player", "true");
    removeButton.textContent = "Remove";

    row.appendChild(input);
    row.appendChild(removeButton);
    listElement.appendChild(row);
}

function collectPlayers(listElement) {
    if (!listElement) return [];
    const inputs = listElement.querySelectorAll("input[data-player]");
    return Array.from(inputs)
        .map((input) => input.value.trim())
        .filter((value) => value.length > 0);
}

function updateBattingLabels() {
    if (!battingTeamSelect) return;
    const homeLabel = teamHomeInput?.value.trim() || "Team A";
    const awayLabel = teamAwayInput?.value.trim() || "Team B";
    const options = battingTeamSelect.querySelectorAll("option");
    if (options[0]) options[0].textContent = homeLabel;
    if (options[1]) options[1].textContent = awayLabel;
}

function updateStartState() {
    if (!startMatchButton || !battingTeamSelect) return;
    const ready =
        battingTeamSelect.value &&
        teamHomeInput?.value.trim() &&
        teamAwayInput?.value.trim();
    startMatchButton.disabled = !ready;
}

setupForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    updateStartState();
    if (startMatchButton?.disabled) {
        return;
    }
    const payload = {
        team_home: teamHomeInput?.value.trim() || "",
        team_away: teamAwayInput?.value.trim() || "",
        players_home: collectPlayers(homePlayersList),
        players_away: collectPlayers(awayPlayersList),
        batting_team: (battingTeamSelect?.value || "home").toString(),
    };

    connect();
    sendMessage("start_match", payload);
    setTimeout(() => {
        window.location.href = "/scoring";
    }, 150);
});

updateRostersButton?.addEventListener("click", () => {
    const payload = {
        team_home: teamHomeInput?.value.trim() || "",
        team_away: teamAwayInput?.value.trim() || "",
        players_home: collectPlayers(homePlayersList),
        players_away: collectPlayers(awayPlayersList),
    };
    connect();
    sendMessage("update_rosters", payload);
    updateStartState();
});

addHomePlayerButton?.addEventListener("click", () => {
    createPlayerRow(homePlayersList);
    updateStartState();
});

addAwayPlayerButton?.addEventListener("click", () => {
    createPlayerRow(awayPlayersList);
    updateStartState();
});

homePlayersList?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches("[data-remove-player]")) {
        target.closest(".player-row")?.remove();
        updateStartState();
    }
});

awayPlayersList?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches("[data-remove-player]")) {
        target.closest(".player-row")?.remove();
        updateStartState();
    }
});

teamHomeInput?.addEventListener("input", updateBattingLabels);
teamAwayInput?.addEventListener("input", updateBattingLabels);
teamHomeInput?.addEventListener("input", updateStartState);
teamAwayInput?.addEventListener("input", updateStartState);
battingTeamSelect?.addEventListener("change", () => {
    updateStartState();
});

if (homePlayersList?.children.length === 0) {
    createPlayerRow(homePlayersList);
    createPlayerRow(homePlayersList);
}
if (awayPlayersList?.children.length === 0) {
    createPlayerRow(awayPlayersList);
    createPlayerRow(awayPlayersList);
}
updateBattingLabels();
updateStartState();
connect();
