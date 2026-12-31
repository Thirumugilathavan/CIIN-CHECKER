import os

# Capture explicit host FLASK_ENV before app import triggers load_dotenv(),
# ensuring VERCEL=1 defaults to production even when a local .env is present.
_explicit_env = os.getenv("FLASK_ENV")

from app import create_app

default_env = "production" if os.getenv("VERCEL") else "development"
resolved_env = _explicit_env or (default_env if os.getenv("VERCEL") else os.getenv("FLASK_ENV", default_env))
app = create_app(resolved_env)

if __name__ == "__main__":
    host = os.getenv("FLASK_RUN_HOST", "0.0.0.0")
    port = int(os.getenv("PORT") or os.getenv("FLASK_RUN_PORT") or "5000")
    debug = resolved_env == "development"
    app.run(host=host, port=port, debug=debug)
