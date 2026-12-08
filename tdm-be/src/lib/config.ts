import config from "config";

type Host = {
    host: string;
};

type SMTP = {
    host: string;
    port: number;
    auth: {
        user: string;
        pass: string;
    };
    secure: boolean;
    tls: {
        ignore: boolean;
        rejectUnauthorized: false;
    };
};

type Auth = {
    // URL of the authentication service (authFede).
    target: string;
    // Public origin of this application, used to build the login callback URL.
    // It must not be derived from request headers (host header poisoning).
    source: string;
    // Whether the session cookie must only be sent over HTTPS.
    secureCookie: boolean;
    // Accepted cookie name prefixes for the /auth/callback query parameter.
    // Restricts which cookies authFede is allowed to set (session fixation).
    allowedCookieNames: string[];
};

type Config = {
    port: number;
    password: string;
    auth: Auth;
    // Number of reverse proxies in front of the app (see Express "trust proxy" setting).
    // Also accepts Express values: "loopback", a comma-separated IP list, or true.
    trustProxy?: number | string | boolean;
    hosts: {
        internal: Host;
        external: Host;
        backend: Host;
    };
    mailFrom?: string;
    smtp: SMTP;
    cron: {
        schedule: string;
        deleteFileOlderThan: number;
    };
    verbose: string;
    inputFormat2labels: Record<
        string,
        {
            summary: string;
            description: string;
            wrapperParameter?: string;
            extensions: string[];
        }
    >;
    flows: Array<{
        id: string;
        featured: boolean;
        input: string;
        inputFormat: string;
        wrapper: string;
        enricher: string;
        retrieve: string;
        retrieveExtension: string;
        summary: string;
        description: string;
        descriptionLink?: string;
    }>;
};

export default config as unknown as Config;
