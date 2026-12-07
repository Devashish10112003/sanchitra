import jwt from "jsonwebtoken";
import { ENV_VARS } from "../config/envVars";
import { Response } from "express";
import { AUTH_COOKIE_MAX_AGE_MS, AUTH_COOKIE_NAME, getAuthCookieOptions } from "./cookie";

export function generateTokenAnsSetCookie(userId:string,res:Response){
    const token=jwt.sign({userId},ENV_VARS.JWT_SECRET,{expiresIn:"30d"})

    res.cookie(AUTH_COOKIE_NAME,token,{
        ...getAuthCookieOptions(),
        maxAge:AUTH_COOKIE_MAX_AGE_MS,
    })

    return token;
}