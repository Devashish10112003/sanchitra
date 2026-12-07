import type { CookieOptions } from "express";

export const AUTH_COOKIE_NAME = "jwt-sanchitra";
export const AUTH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function parseBool(value: string | undefined, fallback: boolean): boolean {
    if (value === undefined || value === "") return fallback;
    return value.toLowerCase() === "true";
}

/**
 * Cookie attributes come from the environment so one build works everywhere:
 *  - COOKIE_SECURE: defaults to true when NODE_ENV=production (HTTPS only).
 *  - COOKIE_DOMAIN: leave unset for a host-only cookie. Setting a parent
 *    domain would share the cookie across every subdomain (test/prod).
 * set and clear must use identical attributes, so both use this helper.
 */
export function getAuthCookieOptions(): CookieOptions {
    const options: CookieOptions = {
        httpOnly: true,
        sameSite: "lax",
        secure: parseBool(process.env.COOKIE_SECURE, process.env.NODE_ENV === "production"),
        path: "/",
    };

    if (process.env.COOKIE_DOMAIN) {
        options.domain = process.env.COOKIE_DOMAIN;
    }

    return options;
}
