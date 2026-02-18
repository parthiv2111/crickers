from __future__ import annotations

import asyncio
import datetime as dt
from typing import Any, Dict, List

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")


def _default_state() -> Dict[str, Any]:
    return {
        "match_started": False,
        "match_complete": False,
        "teams": {"home": "", "away": ""},
        "players": {"home": [], "away": []},
        "batting_team": "home",
        "striker": "",
        "non_striker": "",
        "bowler": "",
        "batter_stats": {"home": {}, "away": {}},
        "bowler_stats": {"home": {}, "away": {}},
        "last_bowler": "",
        "innings": 1,
        "innings_break": False,
        "target": None,
        "innings_scores": {"home": None, "away": None},
        "runs": 0,
        "wickets": 0,
        "overs": 0,
        "balls": 0,
        "current_over": [],  # list of ball descriptors for the current over
        "last_event": "",
        "updated_at": dt.datetime.utcnow().isoformat() + "Z",
    }


class StateStore:
    def __init__(self) -> None:
        self._state: Dict[str, Any] = _default_state()
        self._lock = asyncio.Lock()

    def _init_batter_stats(self, players: List[str]) -> Dict[str, Dict[str, Any]]:
        return {
            player: {"runs": 0, "balls": 0, "out": False}
            for player in players
        }

    def _init_bowler_stats(self, players: List[str]) -> Dict[str, Dict[str, Any]]:
        return {
            player: {"balls": 0, "runs": 0, "wickets": 0}
            for player in players
        }

    def _ensure_batter(self, team_key: str, player: str) -> None:
        if not player:
            return
        stats = self._state["batter_stats"].setdefault(team_key, {})
        if player not in stats:
            stats[player] = {"runs": 0, "balls": 0, "out": False}

    def _ensure_bowler(self, team_key: str, player: str) -> None:
        if not player:
            return
        stats = self._state["bowler_stats"].setdefault(team_key, {})
        if player not in stats:
            stats[player] = {"balls": 0, "runs": 0, "wickets": 0}

    async def get_state(self) -> Dict[str, Any]:
        async with self._lock:
            return dict(self._state)

    async def reset(self) -> Dict[str, Any]:
        async with self._lock:
            self._state = _default_state()
            return dict(self._state)

    async def rematch(self, batting_team: str) -> Dict[str, Any]:
        async with self._lock:
            teams = dict(self._state.get("teams", {"home": "", "away": ""}))
            players = dict(self._state.get(
                "players", {"home": [], "away": []}))
            self._state = _default_state()
            self._state["match_started"] = True
            self._state["teams"] = teams
            self._state["players"] = players
            self._state["batter_stats"] = {
                "home": self._init_batter_stats(players.get("home", [])),
                "away": self._init_batter_stats(players.get("away", [])),
            }
            self._state["bowler_stats"] = {
                "home": self._init_bowler_stats(players.get("home", [])),
                "away": self._init_bowler_stats(players.get("away", [])),
            }
            self._state["batting_team"] = (
                "away" if batting_team == "away" else "home"
            )
            self._state["last_event"] = "Rematch started"
            self._state["updated_at"] = dt.datetime.utcnow().isoformat() + "Z"
            return dict(self._state)

    async def start_match(
        self,
        team_home: str,
        team_away: str,
        players_home: List[str],
        players_away: List[str],
        batting_team: str,
    ) -> Dict[str, Any]:
        async with self._lock:
            self._state = _default_state()
            self._state["match_started"] = True
            self._state["teams"] = {"home": team_home, "away": team_away}
            self._state["players"] = {
                "home": players_home,
                "away": players_away,
            }
            self._state["batter_stats"] = {
                "home": self._init_batter_stats(players_home),
                "away": self._init_batter_stats(players_away),
            }
            self._state["bowler_stats"] = {
                "home": self._init_bowler_stats(players_home),
                "away": self._init_bowler_stats(players_away),
            }
            self._state["batting_team"] = (
                "away" if batting_team == "away" else "home"
            )
            self._state["updated_at"] = dt.datetime.utcnow().isoformat() + "Z"
            return dict(self._state)

    async def apply_score_event(
        self,
        runs: int,
        wicket: bool,
        count_ball: bool,
        label: str,
    ) -> Dict[str, Any]:
        async with self._lock:
            if not self._state.get("match_started"):
                return dict(self._state)
            if self._state.get("match_complete"):
                self._state["last_event"] = "Match complete"
                return dict(self._state)
            if self._state.get("innings_break"):
                return dict(self._state)
            if not self._state.get("striker") or not self._state.get("non_striker"):
                self._state["last_event"] = "Select current batters"
                return dict(self._state)
            if not self._state.get("bowler"):
                self._state["last_event"] = "Select current bowler"
                return dict(self._state)

            batting_team = self._state.get("batting_team", "home")
            bowling_team = "away" if batting_team == "home" else "home"
            striker = self._state.get("striker", "")
            non_striker = self._state.get("non_striker", "")
            bowler = self._state.get("bowler", "")

            self._ensure_batter(batting_team, striker)
            self._ensure_batter(batting_team, non_striker)
            self._ensure_bowler(bowling_team, bowler)

            self._state["runs"] += max(0, runs)
            if wicket:
                self._state["wickets"] += 1
            if count_ball:
                self._state["balls"] += 1
                if self._state["balls"] >= 6:
                    extra_overs = self._state["balls"] // 6
                    self._state["overs"] += extra_overs
                    self._state["balls"] = self._state["balls"] % 6

            batter_stats = self._state["batter_stats"][batting_team][striker]
            bowler_stats = self._state["bowler_stats"][bowling_team][bowler]

            if count_ball:
                batter_stats["balls"] += 1
                bowler_stats["balls"] += 1

            if count_ball:
                batter_stats["runs"] += max(0, runs)

            bowler_stats["runs"] += max(0, runs)

            # Build a ball descriptor for the over dots display
            if wicket:
                ball_desc = {"type": "wicket", "label": "W"}
            elif not count_ball:
                # Extra (wide / no-ball) — figure out which from label
                lbl_lower = label.lower()
                if "wide" in lbl_lower or "wd" in lbl_lower:
                    ball_desc = {"type": "wide", "label": f"Wd+{runs}" if runs else "Wd"}
                else:
                    ball_desc = {"type": "noball", "label": f"Nb+{runs}" if runs else "Nb"}
            elif runs == 0:
                ball_desc = {"type": "dot", "label": "•"}
            elif runs == 4:
                ball_desc = {"type": "four", "label": "4"}
            elif runs == 6:
                ball_desc = {"type": "six", "label": "6"}
            else:
                ball_desc = {"type": "runs", "label": str(runs)}

            # Append to current over; reset when a new over just started
            if not isinstance(self._state.get("current_over"), list):
                self._state["current_over"] = []
            self._state["current_over"].append(ball_desc)

            if wicket:
                batter_stats["out"] = True
                bowler_stats["wickets"] += 1
                self._state["striker"] = ""
                total_batters = len(self._state.get(
                    "players", {}).get(batting_team, []))
                if total_batters and self._state["wickets"] >= max(0, total_batters - 1):
                    self._state["non_striker"] = ""
                    self._state["bowler"] = ""
                    self._state["innings_scores"][batting_team] = {
                        "runs": self._state["runs"],
                        "wickets": self._state["wickets"],
                        "overs": self._state["overs"],
                        "balls": self._state["balls"],
                    }
                    if self._state.get("innings", 1) == 1:
                        self._state["target"] = self._state["runs"] + 1
                        self._state["innings_break"] = True
                        chasing_team = "away" if batting_team == "home" else "home"
                        team_label = self._state.get(
                            "teams", {}).get(chasing_team, "")
                        self._state["last_event"] = (
                            f"Target for {team_label or chasing_team}: {self._state['target']}"
                        )
                    else:
                        defending_team = "away" if batting_team == "home" else "home"
                        first_runs = (
                            self._state.get("innings_scores", {})
                            .get(defending_team, {})
                            .get("runs", 0)
                        )
                        if self._state["runs"] >= self._state.get("target", 0):
                            wickets_left = max(
                                0, (total_batters - 1) - self._state["wickets"])
                            winner = self._state.get("teams", {}).get(
                                batting_team, batting_team)
                            self._state["last_event"] = (
                                f"{winner} won by {wickets_left} wickets"
                            )
                        else:
                            runs_gap = max(0, first_runs - self._state["runs"])
                            if runs_gap == 0:
                                self._state["last_event"] = "Match tied"
                            else:
                                winner = self._state.get("teams", {}).get(
                                    defending_team, defending_team)
                                self._state["last_event"] = (
                                    f"{winner} won by {runs_gap} runs"
                                )
                        self._state["match_complete"] = True
                else:
                    self._state["last_event"] = "Wicket - select new batter"
            else:
                self._state["last_event"] = label
                if count_ball and runs % 2 == 1:
                    self._state["striker"], self._state["non_striker"] = (
                        self._state["non_striker"],
                        self._state["striker"],
                    )
                if self._state.get("innings", 1) == 2 and self._state.get("target"):
                    if self._state["runs"] >= self._state["target"]:
                        total_batters = len(self._state.get(
                            "players", {}).get(batting_team, []))
                        wickets_left = max(
                            0, (total_batters - 1) - self._state["wickets"])
                        winner = self._state.get("teams", {}).get(
                            batting_team, batting_team)
                        self._state["last_event"] = f"{winner} won by {wickets_left} wickets"
                        self._state["match_complete"] = True
                        self._state["striker"] = ""
                        self._state["non_striker"] = ""
                        self._state["bowler"] = ""
            if count_ball and self._state["balls"] == 0 and self._state.get("bowler"):
                self._state["last_bowler"] = bowler
                if self._state.get("striker") and self._state.get("non_striker"):
                    self._state["striker"], self._state["non_striker"] = (
                        self._state["non_striker"],
                        self._state["striker"],
                    )
                self._state["bowler"] = ""
                self._state["last_event"] = "Over complete - select new bowler"
                # Reset over history for the new over
                self._state["current_over"] = []
            self._state["updated_at"] = dt.datetime.utcnow().isoformat() + "Z"
            return dict(self._state)

    async def set_batting_team(self, team_key: str) -> Dict[str, Any]:
        async with self._lock:
            if self._state.get("match_complete"):
                return dict(self._state)
            self._state["batting_team"] = "away" if team_key == "away" else "home"
            self._state["striker"] = ""
            self._state["non_striker"] = ""
            self._state["bowler"] = ""
            self._state["last_bowler"] = ""
            if self._state.get("innings_break"):
                self._state["innings_break"] = False
                self._state["innings"] = 2
                self._state["runs"] = 0
                self._state["wickets"] = 0
                self._state["overs"] = 0
                self._state["balls"] = 0
                self._state["last_event"] = "Second innings start"
            else:
                self._state["last_event"] = "Batting team switched"
            self._state["updated_at"] = dt.datetime.utcnow().isoformat() + "Z"
            return dict(self._state)

    async def update_rosters(
        self,
        team_home: str,
        team_away: str,
        players_home: List[str],
        players_away: List[str],
    ) -> Dict[str, Any]:
        async with self._lock:
            if team_home:
                self._state["teams"]["home"] = team_home
            if team_away:
                self._state["teams"]["away"] = team_away
            self._state["players"] = {
                "home": players_home,
                "away": players_away,
            }
            self._state["batter_stats"] = {
                "home": {
                    player: self._state["batter_stats"].get("home", {}).get(
                        player, {"runs": 0, "balls": 0, "out": False}
                    )
                    for player in players_home
                },
                "away": {
                    player: self._state["batter_stats"].get("away", {}).get(
                        player, {"runs": 0, "balls": 0, "out": False}
                    )
                    for player in players_away
                },
            }
            self._state["bowler_stats"] = {
                "home": {
                    player: self._state["bowler_stats"].get("home", {}).get(
                        player, {"balls": 0, "runs": 0, "wickets": 0}
                    )
                    for player in players_home
                },
                "away": {
                    player: self._state["bowler_stats"].get("away", {}).get(
                        player, {"balls": 0, "runs": 0, "wickets": 0}
                    )
                    for player in players_away
                },
            }
            batting_team = self._state.get("batting_team", "home")
            bowling_team = "away" if batting_team == "home" else "home"
            if self._state.get("striker") not in self._state["players"][batting_team]:
                self._state["striker"] = ""
            if (
                self._state.get("non_striker")
                not in self._state["players"][batting_team]
            ):
                self._state["non_striker"] = ""
            if self._state.get("bowler") not in self._state["players"][bowling_team]:
                self._state["bowler"] = ""
            if (
                self._state.get("last_bowler")
                not in self._state["players"][bowling_team]
            ):
                self._state["last_bowler"] = ""
            self._state["last_event"] = "Rosters updated"
            self._state["updated_at"] = dt.datetime.utcnow().isoformat() + "Z"
            return dict(self._state)

    async def update_players(
        self,
        striker: str,
        non_striker: str,
        bowler: str,
    ) -> Dict[str, Any]:
        async with self._lock:
            batting_team = self._state.get("batting_team", "home")
            bowling_team = "away" if batting_team == "home" else "home"
            if striker == non_striker:
                return dict(self._state)
            if bowler and bowler == self._state.get("last_bowler"):
                self._state["last_event"] = "Select a different bowler"
                return dict(self._state)
            self._ensure_batter(batting_team, striker)
            self._ensure_batter(batting_team, non_striker)
            self._ensure_bowler(bowling_team, bowler)
            self._state["striker"] = striker
            self._state["non_striker"] = non_striker
            self._state["bowler"] = bowler
            self._state["last_event"] = "Current players set"
            self._state["updated_at"] = dt.datetime.utcnow().isoformat() + "Z"
            return dict(self._state)


store = StateStore()
clients: List[WebSocket] = []
clients_lock = asyncio.Lock()


async def _broadcast_state(state: Dict[str, Any]) -> None:
    payload = {"type": "state", "payload": state}
    async with clients_lock:
        alive: List[WebSocket] = []
        for ws in clients:
            try:
                await ws.send_json(payload)
                alive.append(ws)
            except RuntimeError:
                continue
        clients[:] = alive


@app.get("/")
async def root() -> RedirectResponse:
    return RedirectResponse(url="/admin")


@app.get("/admin")
async def admin_page() -> FileResponse:
    return FileResponse("static/admin.html")


@app.get("/scoreboard")
async def scoreboard_page() -> FileResponse:
    return FileResponse("static/scoreboard.html")


@app.get("/scoring")
async def scoring_page() -> FileResponse:
    return FileResponse("static/scoring.html")


@app.get("/state")
async def get_state() -> JSONResponse:
    state = await store.get_state()
    return JSONResponse(state)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await websocket.accept()
    async with clients_lock:
        clients.append(websocket)
    await websocket.send_json({"type": "state", "payload": await store.get_state()})

    try:
        while True:
            message = await websocket.receive_json()
            msg_type = message.get("type")
            payload = message.get("payload", {})

            if msg_type == "start_match":
                state = await store.start_match(
                    payload.get("team_home", ""),
                    payload.get("team_away", ""),
                    payload.get("players_home", []),
                    payload.get("players_away", []),
                    payload.get("batting_team", "home"),
                )
                await _broadcast_state(state)
            elif msg_type == "score_event":
                runs = int(payload.get("runs", 0))
                wicket = bool(payload.get("wicket", False))
                count_ball = bool(payload.get("count_ball", True))
                label = payload.get("label", "Score update")
                state = await store.apply_score_event(runs, wicket, count_ball, label)
                await _broadcast_state(state)
            elif msg_type == "set_batting_team":
                state = await store.set_batting_team(payload.get("team", "home"))
                await _broadcast_state(state)
            elif msg_type == "reset_match":
                batting_team = payload.get("batting_team")
                if batting_team:
                    state = await store.rematch(batting_team)
                else:
                    state = await store.reset()
                await _broadcast_state(state)
            elif msg_type == "set_players":
                state = await store.update_players(
                    payload.get("striker", ""),
                    payload.get("non_striker", ""),
                    payload.get("bowler", ""),
                )
                await _broadcast_state(state)
            elif msg_type == "update_rosters":
                state = await store.update_rosters(
                    payload.get("team_home", ""),
                    payload.get("team_away", ""),
                    payload.get("players_home", []),
                    payload.get("players_away", []),
                )
                await _broadcast_state(state)
            elif msg_type == "rematch":
                state = await store.rematch(payload.get("batting_team", "home"))
                await _broadcast_state(state)
    except WebSocketDisconnect:
        async with clients_lock:
            if websocket in clients:
                clients.remove(websocket)
