import {
    HTTP_BAD_REQUEST,
    HTTP_FOUND,
    HTTP_MULTIPLE_CHOICES,
    HTTP_OK,
    HTTP_SERVICE_UNAVAILABLE,
} from '~/lib/http';
import environment from '~/lib/config';
import logger from '~/lib/logger';

import axios from 'axios';
import express from 'express';

type AuthFedeUser = {
    _id?: string;
    _email?: string;
    _displayName?: string;
    _firstName?: string;
    _lastName?: string;
    _institution?: string;
    _o?: string;
    _ou?: string;
    _eppn?: string;
    _affiliation?: string;
};

// Response headers expected by the reverse proxy (forwardAuth) after a successful check.
const USER_HEADER_MAP: ReadonlyArray<readonly [string, keyof AuthFedeUser]> = [
    ['X-Remote-User', '_id'],
    ['X-Email', '_email'],
    ['X-Display-Name', '_displayName'],
    ['X-First-Name', '_firstName'],
    ['X-Last-Name', '_lastName'],
    ['X-Institution', '_institution'],
    ['X-Organisation', '_o'],
    ['X-Ou', '_ou'],
    ['X-Eppn', '_eppn'],
    ['X-Affiliation', '_affiliation'],
];

const CALLBACK_PATH = '/auth/callback';

const AUTH_TARGET = environment.auth.target.replace(/\/+$/, '');
const PUBLIC_ORIGIN = environment.auth.source.replace(/\/+$/, '');

// authFede redirects back to this URL after a successful login.
// It is built from the configuration, never from request headers, to avoid open redirects.
const buildCallbackUrl = (): string => `${PUBLIC_ORIGIN}${CALLBACK_PATH}`;

const buildLoginUrl = (): string =>
    `${AUTH_TARGET}/?target=${encodeURIComponent(buildCallbackUrl())}`;

// authFede returns a cookie name coming from the URL: only accept the expected ones,
// so that /auth/callback cannot be used to set arbitrary cookies (session fixation).
const isAllowedCookieName = (name: string): boolean =>
    environment.auth.allowedCookieNames.some((allowedName) => name.startsWith(allowedName));

const router = express.Router();

// --- Route de login : redirige vers authFede sans passer par forwardAuth ---
router.get('/login', (_req, res) => {
    const redirect = buildLoginUrl();
    logger.info(`/auth/login vers ${redirect}`);
    res.redirect(HTTP_FOUND, redirect);
});

// --- Route de callback : reçoit le cookie en paramètre, le pose et redirige vers / ---
router.get('/callback', (req, res) => {
    const rawCookie = req.query.cookie;

    if (typeof rawCookie !== 'string') {
        logger.warn('/auth/callback: missing cookie parameter');
        return res.status(HTTP_BAD_REQUEST).send('Missing cookie parameter');
    }

    // Split on the first '=' only: cookie values may contain '=' (e.g. base64 padding).
    const separator = rawCookie.indexOf('=');
    const cookieName = separator === -1 ? '' : rawCookie.slice(0, separator);
    const cookieValue = separator === -1 ? '' : rawCookie.slice(separator + 1);

    if (!cookieName || !cookieValue) {
        logger.warn('/auth/callback: malformed cookie parameter');
        return res.status(HTTP_BAD_REQUEST).send('Missing cookie parameter');
    }

    if (!isAllowedCookieName(cookieName)) {
        logger.warn(`/auth/callback: refused unexpected cookie "${cookieName}"`);
        return res.status(HTTP_BAD_REQUEST).send('Unexpected cookie');
    }

    res.cookie(cookieName, cookieValue, {
        httpOnly: true,
        secure: environment.auth.secureCookie,
        sameSite: 'lax',
    });
    const redirect = `${PUBLIC_ORIGIN}/`;
    logger.info(`/auth/callback vers ${redirect}`);
    res.redirect(HTTP_FOUND, redirect);
});

// --- Route de vérification : appelée par forwardAuth à chaque requête ---
router.get('/check', async (req, res) => {
    try {
        const response = await axios.get(`${AUTH_TARGET}/`, {
            headers: {
                // Transmet le cookie Shibboleth posé par authFede
                Cookie: req.get('cookie') ?? '',
                'X-Forwarded-For': req.get('x-forwarded-for') ?? req.ip,
            },
            maxRedirects: 0,
            validateStatus: () => true,
        });

        if (response.status >= HTTP_OK && response.status < HTTP_MULTIPLE_CHOICES) {
            const data: AuthFedeUser =
                typeof response.data === 'object' && response.data !== null
                    ? (response.data as AuthFedeUser)
                    : {};

            for (const [header, field] of USER_HEADER_MAP) {
                res.set(header, String(data[field] ?? ''));
            }

            logger.debug('/auth/check is OK');
            res.sendStatus(HTTP_OK);
            return;
        }

        // Pas de session Shibboleth → on indique où s'authentifier
        logger.debug('/auth/check: no session, redirecting to authFede');
        res.redirect(HTTP_FOUND, buildLoginUrl());
    } catch (err) {
        logger.error(`Auth check error: ${err instanceof Error ? err.message : String(err)}`);
        res.sendStatus(HTTP_SERVICE_UNAVAILABLE);
    }
});

export default router;
