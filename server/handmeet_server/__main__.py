import uvicorn

from .app import create_app
from .config import HOST, Config


def main() -> None:
    config = Config.from_env()
    print(f"HandMeet: http://localhost:{config.port}  (press Ctrl+C to stop)")
    # No access log: request paths must not become a record of someone's meetings.
    uvicorn.run(create_app(config), host=HOST, port=config.port, access_log=False)


if __name__ == "__main__":
    main()
