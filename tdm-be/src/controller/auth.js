import { HTTP_OK, HTTP_BAD_REQUEST, HTTP_SERVICE_UNAVAILABLE, HTTP_FOUND, HTTP_MULTIPLE_CHOICES } from "~/lib/http";
import logger from "~/lib/logger";

import express from "express";
import axios from "axios";
import cookieParser from "cookie-parser";

const router = express.Router();

const { target, source, secure } = require("./config.json");
const app = express();

app.set("trust proxy", true);
app.use(cookieParser());
app.use((req, res, next) => {
    res.set("Connection", "close");
    next();
});

const AUTH_URL = "https://api.istex.fr/authFede";
const PUBLIC_HOST = "https://tdm-factory.istex.fr";

// --- Route de login : redirige vers authFede sans passer par forwardAuth ---
router.get("/login", (req, res) => {
    const host = PUBLIC_HOST || req.headers["x-forwarded-host"] || req.hostname;
    const callbackUrl = `${host}/auth/callback`;
    const redirect = `${AUTH_URL}/?target=${encodeURIComponent(callbackUrl)}`;
    logger.error(`/auth/login vers ${redirect}`);
    res.redirect(HTTP_FOUND, redirect);
});

// --- Route de callback : reçoit le cookie en paramètre, le pose et redirige vers / ---
router.get("/callback", (req, res) => {
    const host = PUBLIC_HOST || req.headers["x-forwarded-host"] || req.hostname;
    const cookieRaw = req.query.cookie;
    const [cookieName, cookieValue] = String(cookieRaw).split("=");

    if (!cookieValue) {
        logger.error(`/auth/callback is KO`);
        return res.status(HTTP_BAD_REQUEST).send("Missing cookie parameter");
    }

    res.cookie(cookieName, cookieValue, {
        httpOnly: true,
        secure,
        sameSite: "Lax",
    });
    const redirect = `${host}/`;
    logger.error(`/auth/callback vers ${redirect}`);
    res.redirect(HTTP_FOUND, redirect);
});

// --- Route de vérification : routerelée par forwardAuth à chaque requête ---
router.get("/check", async (req, res) => {
    try {
        const response = await axios.get(`${AUTH_URL}/`, {
            headers: {
                // Transmet le cookie Shibboleth posé par authFede
                Cookie: req.headers["cookie"] || "",
                "X-Forwarded-For": req.headers["x-forwarded-for"] || req.ip,
            },
            maxRedirects: 0,
            validateStatus: () => true,
        });

        if (response.status >= HTTP_OK && response.status < HTTP_MULTIPLE_CHOICES) {
            const data = response.data;

            res.set("X-Remote-User", data._id || "");
            res.set("X-Email", data._email || "");
            res.set("X-Display-Name", data._displayName || "");
            res.set("X-First-Name", data._firstName || "");
            res.set("X-Last-Name", data._lastName || "");
            res.set("X-Institution", data._institution || "");
            res.set("X-Organisation", data._o || "");
            res.set("X-Ou", data._ou || "");
            res.set("X-Eppn", data._eppn || "");
            res.set("X-Affiliation", data._affiliation || "");

            logger.error(`/auth/check is OK`);
            res.sendStatus(HTTP_OK);
        } else {
            // Pas de session Shibboleth → on indique où s'authentifier
            const host = PUBLIC_HOST || req.headers["x-forwarded-host"] || req.hostname;
            const callbackUrl = `${host}/auth/callback`;
            const redirect = `${AUTH_URL}/?target=${encodeURIComponent(callbackUrl)}`;
            logger.error(`/auth/login vers ${redirect}`);
            res.redirect(HTTP_FOUND, redirect);
        }
    } catch (err) {
        logger.error("Auth check error:", err.message);
        res.sendStatus(HTTP_SERVICE_UNAVAILABLE);
    }
});

export default router;
