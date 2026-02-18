const strikerSelect = document.getElementById("striker-select");
const nonStrikerSelect = document.getElementById("non-striker-select");
const bowlerSelect = document.getElementById("bowler-select");
const setPlayersButton = document.getElementById("set-players");
const playerModal = document.getElementById("player-modal");
const scoringButtons = document.querySelectorAll("#scoring-buttons button");
const switchBattingButton = document.getElementById("switch-batting");
const rematchButton = document.getElementById("rematch-match");
const resetMatchButton = document.getElementById("reset-match");
const rematchModal = document.getElementById("rematch-modal");
const rematchSelect = document.getElementById("rematch-batting-select");
const rematchConfirm = document.getElementById("rematch-confirm");
const rematchCancel = document.getElementById("rematch-cancel");
const rematchTitle = document.getElementById("rematch-title");
const rematchSubtext = document.getElementById("rematch-subtext");

let rematchMode = "rematch";

const battingTeamName = document.getElementById("batting-team-name");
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
let currentState = null;

function getSocketUrl() {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${window.location.host}/ws`;
}

function connect() {
    ws = new WebSocket(getSocketUrl());

    ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === "state") {
            currentState = message.payload;
            renderState(currentState);
        }
    };

    ws.onclose = () => {
        setTimeout(connect, 1500);
    };
}

function sendMessage(type, payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return;
    }
    ws.send(JSON.stringify({ type, payload }));
}

function renderState(state) {
    const battingLabel = state.batting_team === "away" ? state.teams.away : state.teams.home;
    battingTeamName.textContent = battingLabel || "Waiting...";
    score.textContent = `${state.runs}/${state.wickets}`;
    overs.textContent = `${state.overs}.${state.balls}`;
    lastEvent.textContent = state.last_event || "Match not started yet.";
    renderCurrentBatters(state);
    renderBowler(state);
    renderBattersList(state);
    renderOverDots(state.current_over || [], state.balls || 0);
    updatePlayerOptions(state);
    updateControls(state);
    updateRematchOptions(state);
    updateRematchControls(state);
    toggleModal(state);
}

function updatePlayerOptions(state) {
    const battingTeam = state.batting_team === "away" ? "away" : "home";
    const bowlingTeam = battingTeam === "away" ? "home" : "away";
    const battingPlayers = state.players[battingTeam] || [];
    const bowlingPlayers = state.players[bowlingTeam] || [];
    const batterStats = state.batter_stats?.[battingTeam] || {};

    let currentStriker = strikerSelect.value || state.striker;
    let currentNonStriker = nonStrikerSelect.value || state.non_striker;
    let currentBowler = bowlerSelect.value || state.bowler;
    const lastBowler = state.last_bowler || "";

    if (!state.bowler && state.striker && state.non_striker) {
        currentStriker = state.striker;
        currentNonStriker = state.non_striker;
    }
    if (currentBowler && currentBowler === lastBowler) {
        currentBowler = "";
    }

    strikerSelect.innerHTML = '<option value="">Select striker</option>';
    nonStrikerSelect.innerHTML = '<option value="">Select non-striker</option>';

    const availableBatters = battingPlayers.filter(
        (player) => !(batterStats[player]?.out)
    );

    availableBatters
        .filter((player) => player !== currentNonStriker)
        .forEach((player) => {
            const strikerOption = document.createElement("option");
            strikerOption.value = player;
            strikerOption.textContent = player;
            strikerSelect.appendChild(strikerOption);
        });

    availableBatters
        .filter((player) => player !== currentStriker)
        .forEach((player) => {
            const nonStrikerOption = document.createElement("option");
            nonStrikerOption.value = player;
            nonStrikerOption.textContent = player;
            nonStrikerSelect.appendChild(nonStrikerOption);
        });

    bowlerSelect.innerHTML = '<option value="">Select bowler</option>';
    bowlingPlayers.forEach((player) => {
        const option = document.createElement("option");
        option.value = player;
        option.textContent = player;
        if (player === lastBowler) {
            option.disabled = true;
        }
        bowlerSelect.appendChild(option);
    });

    strikerSelect.value = currentStriker || "";
    nonStrikerSelect.value = currentNonStriker || "";
    bowlerSelect.value = currentBowler || "";
}

function updateControls(state) {
    const canScore =
        !!state.striker &&
        !!state.non_striker &&
        !!state.bowler &&
        state.striker !== state.non_striker;
    const modalReady =
        strikerSelect.value &&
        nonStrikerSelect.value &&
        bowlerSelect.value &&
        strikerSelect.value !== nonStrikerSelect.value;
    setPlayersButton.disabled = !modalReady;
    scoringButtons.forEach((button) => {
        button.disabled = !canScore;
    });
}

function updateRematchOptions(state) {
    if (!rematchSelect) return;
    const currentValue = rematchSelect.value || state.batting_team || "home";
    const homeLabel = state.teams?.home || "Home";
    const awayLabel = state.teams?.away || "Away";

    rematchSelect.innerHTML = "";
    [
        { value: "home", label: homeLabel },
        { value: "away", label: awayLabel },
    ].forEach((team) => {
        const option = document.createElement("option");
        option.value = team.value;
        option.textContent = team.label;
        rematchSelect.appendChild(option);
    });

    rematchSelect.value = currentValue;
}

function updateRematchControls(state) {
    if (!rematchButton) return;
    rematchButton.disabled = !state.match_complete;
    if (!state.match_complete) {
        rematchModal?.classList.remove("is-open");
    }
}

function toggleRematchModal(isOpen) {
    if (!rematchModal) return;
    rematchModal.classList.toggle("is-open", isOpen);
}

function setRematchModalContent(mode) {
    rematchMode = mode;
    if (!rematchTitle || !rematchSubtext || !rematchConfirm) return;
    if (mode === "reset") {
        rematchTitle.textContent = "Reset Match";
        rematchSubtext.textContent = "Choose the batting team to restart the match.";
        rematchConfirm.textContent = "Start Match";
    } else {
        rematchTitle.textContent = "Start Rematch";
        rematchSubtext.textContent = "Choose the batting team for the rematch.";
        rematchConfirm.textContent = "Start Rematch";
    }
}

function toggleModal(state) {
    if (!playerModal) return;
    if (state.innings_break || state.match_complete) {
        playerModal.classList.remove("is-open");
        return;
    }
    const shouldOpen = !state.striker || !state.non_striker || !state.bowler;
    playerModal.classList.toggle("is-open", shouldOpen);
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

setPlayersButton?.addEventListener("click", () => {
    if (!strikerSelect.value || !nonStrikerSelect.value || !bowlerSelect.value) {
        return;
    }
    if (strikerSelect.value === nonStrikerSelect.value) {
        return;
    }
    sendMessage("set_players", {
        striker: strikerSelect.value,
        non_striker: nonStrikerSelect.value,
        bowler: bowlerSelect.value,
    });
});

function handlePlayerSelectChange() {
    const state = currentState || {};
    if (strikerSelect?.value && strikerSelect.value === nonStrikerSelect?.value) {
        nonStrikerSelect.value = "";
    }
    if (nonStrikerSelect?.value && nonStrikerSelect.value === strikerSelect?.value) {
        strikerSelect.value = "";
    }
    updatePlayerOptions(state);
    updateControls(state);
}

strikerSelect?.addEventListener("change", handlePlayerSelectChange);
nonStrikerSelect?.addEventListener("change", handlePlayerSelectChange);
bowlerSelect?.addEventListener("change", handlePlayerSelectChange);

scoringButtons.forEach((button) => {
    button.addEventListener("click", () => {
        const runs = parseInt(button.getAttribute("data-run") || "0", 10);
        const wicket = button.getAttribute("data-wicket") === "true";
        const countBall = button.getAttribute("data-ball") !== "false";
        const label = button.textContent?.trim() || "Score update";

        sendMessage("score_event", {
            runs,
            wicket,
            count_ball: countBall,
            label,
        });
    });
});

switchBattingButton?.addEventListener("click", () => {
    if (!currentState) return;
    const nextTeam = currentState.batting_team === "home" ? "away" : "home";
    sendMessage("set_batting_team", { team: nextTeam });
});

resetMatchButton?.addEventListener("click", () => {
    setRematchModalContent("reset");
    toggleRematchModal(true);
});

rematchButton?.addEventListener("click", () => {
    if (!currentState?.match_complete) return;
    setRematchModalContent("rematch");
    toggleRematchModal(true);
});

rematchConfirm?.addEventListener("click", () => {
    if (!rematchSelect?.value) return;
    if (rematchMode === "reset") {
        sendMessage("reset_match", { batting_team: rematchSelect.value });
    } else {
        sendMessage("rematch", { batting_team: rematchSelect.value });
    }
    toggleRematchModal(false);
});

rematchCancel?.addEventListener("click", () => {
    toggleRematchModal(false);
});

rematchModal?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches("[data-rematch-close]")) {
        toggleRematchModal(false);
    }
});

connect();
