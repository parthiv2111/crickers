# Crickers Live Scoreboard

A minimal FastAPI + WebSocket foundation for real-time cricket scoring with an admin console and live scoreboard. Everything runs in-memory on the server.

## Run

1. Create and activate a virtual environment.
2. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

3. Start the server:

   ```bash
   uvicorn app.main:app --reload
   ```

4. Open:

- Admin console: http://localhost:8000/admin
- Scoreboard: http://localhost:8000/scoreboard

## Notes

- No database. State resets when the server restarts.
- WebSocket endpoint: /ws
- JSON state endpoint: /state
