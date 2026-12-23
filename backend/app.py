"""Application entrypoint for the Attendance Management System API."""
from __future__ import annotations

import logging
import os

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from core.db import init_db
from core.face import model_manager
from core.security import bcrypt

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def create_app() -> Flask:
    load_dotenv(os.path.join(BASE_DIR, ".env"))
    load_dotenv(os.path.join(os.path.dirname(BASE_DIR), ".env"))

    app = Flask(__name__)
    app.config["JSON_SORT_KEYS"] = False
    app.config["MAX_CONTENT_LENGTH"] = 32 * 1024 * 1024

    origins = os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    )
    CORS(
        app,
        resources={r"/api/*": {"origins": [o.strip() for o in origins.split(",") if o.strip()]}},
        allow_headers=["Content-Type", "Authorization"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        supports_credentials=False,
    )

    init_db(app)
    bcrypt.init_app(app)

    from routes.admin import bp as admin_bp
    from routes.auth import bp as auth_bp
    from routes.shared import bp as shared_bp
    from routes.student import bp as student_bp
    from routes.teacher import bp as teacher_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(teacher_bp)
    app.register_blueprint(student_bp)
    app.register_blueprint(shared_bp)

    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )

    @app.get("/")
    def index():
        return jsonify(
            {
                "success": True,
                "service": "Attendance Management System API",
                "version": "2.0",
                "health": "/api/health",
            }
        )

    @app.errorhandler(HTTPException)
    def handle_http_error(exc: HTTPException):
        if request.path.startswith("/api/"):
            return (
                jsonify({"success": False, "error": exc.description}),
                exc.code or 500,
            )
        return exc

    @app.errorhandler(Exception)
    def handle_unexpected_error(exc: Exception):
        app.logger.exception("Unhandled error")
        if request.path.startswith("/api/"):
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "An unexpected server error occurred",
                    }
                ),
                500,
            )
        raise exc

    if os.getenv("FACE_WARMUP", "1") not in ("0", "false", "False"):
        model_manager.warm_up_async()

    return app


app = create_app()


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "0") in ("1", "true", "True")
    app.run(host=os.getenv("HOST", "0.0.0.0"), port=port, debug=debug, threaded=True)
