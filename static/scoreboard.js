const connStatus = document.getElementById("conn-status");
const battingTeam = document.getElementById("batting-team");
const score = document.getElementById("score");
const overs = document.getElementById("overs");
const lastEvent = document.getElementById("last-event");
const strikerName = document.getElementById("striker-name");
const nonStrikerName = document.getElementById("non-striker-name");
const strikerStats = document.getElementById("striker-stats");
const nonStrikerStats = document.getElementById("non-striker-stats");
const bowlerName = document.getElementById("bowler-name");
const bowlerFigures = document.getElementById("bowler-figures");
const battersList = document.getElementById("batters-list");
const overDots = document.getElementById("over-dots");

let ws;

function getSocketUrl() {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${window.location.host}/ws`;
}

function connect() {
    ws = new WebSocket(getSocketUrl());

    ws.onopen = () => {
        connStatus.textContent = "Connected";
    };

    ws.onclose = () => {
        connStatus.textContent = "Disconnected";
        setTimeout(connect, 1500);
    };

    ws.onerror = () => {
        connStatus.textContent = "Error";
    };

    ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === "state") {
            renderState(message.payload);
        }
    };
}

function renderState(state) {
    const battingLabel = state.batting_team === "away" ? state.teams.away : state.teams.home;
    battingTeam.textContent = battingLabel || "Waiting...";
    score.textContent = `${state.runs}/${state.wickets}`;
    overs.textContent = `${state.overs}.${state.balls}`;
    lastEvent.textContent = state.last_event || "Match not started yet.";
    renderCurrentBatters(state);
    renderBowler(state);
    renderBattersList(state);
    renderOverDots(state.current_over || [], state.balls || 0);
}

function renderCurrentBatters(state) {
    const battingTeam = state.batting_team === "away" ? "away" : "home";
    const stats = state.batter_stats?.[battingTeam] || {};
    const striker = state.striker || "-";
    const nonStriker = state.non_striker || "-";
    const strikerStat = stats[striker] || { runs: 0, balls: 0 };
    const nonStrikerStat = stats[nonStriker] || { runs: 0, balls: 0 };

    strikerName.textContent = striker;
    nonStrikerName.textContent = nonStriker;
    strikerStats.textContent = `${strikerStat.runs} (${strikerStat.balls})`;
    nonStrikerStats.textContent = `${nonStrikerStat.runs} (${nonStrikerStat.balls})`;
}

function renderBowler(state) {
    const battingTeam = state.batting_team === "away" ? "away" : "home";
    const bowlingTeam = battingTeam === "away" ? "home" : "away";
    const bowler = state.bowler || "-";
    const stats = state.bowler_stats?.[bowlingTeam]?.[bowler] || {
        runs: 0,
        balls: 0,
        wickets: 0,
    };
    const overs = Math.floor(stats.balls / 6);
    const balls = stats.balls % 6;
    bowlerName.textContent = bowler;
    bowlerFigures.textContent = `${stats.wickets}-${stats.runs} (${overs}.${balls})`;
}

function renderBattersList(state) {
    const battingTeam = state.batting_team === "away" ? "away" : "home";
    const stats = state.batter_stats?.[battingTeam] || {};
    const players = state.players?.[battingTeam] || [];
    battersList.innerHTML = "";
    players.forEach((player) => {
        const stat = stats[player] || { runs: 0, balls: 0, out: false };
        const item = document.createElement("li");
        item.className = "batters-row";
        if (stat.out) item.classList.add("out");
        if (player === state.striker) item.classList.add("strike");
        const status = stat.out
            ? "out"
            : player === state.striker
                ? "on strike"
                : player === state.non_striker
                    ? "non-striker"
                    : "not out";
        item.innerHTML = `
      <span class="batter-name">${player}</span>
      <span class="batter-meta">${stat.runs} (${stat.balls})</span>
      <span class="batter-status">${status}</span>
    `;
        battersList.appendChild(item);
    });
}

function renderOverDots(currentOver, balls) {
    overDots.innerHTML = "";
    // Show actual ball outcomes for delivered balls
    currentOver.forEach((ball) => {
        const chip = document.createElement("span");
        chip.className = `dot dot--${ball.type}`;
        chip.textContent = ball.label;
        overDots.appendChild(chip);
    });
    // Show empty slots for remaining balls in the over
    const delivered = currentOver.length;
    const remaining = Math.max(0, 6 - delivered);
    for (let i = 0; i < remaining; i++) {
        const empty = document.createElement("span");
        empty.className = "dot dot--empty";
        overDots.appendChild(empty);
    }
}

connect();
