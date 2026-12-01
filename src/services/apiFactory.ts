import { Api, createApi } from "../core/api";
import { SERVER_BASE } from "../core/links";
import { appleAuth } from "./auth";

/** The real client. Every build of this app talks to the one production server. */
export function makeApi(): Api {
  return createApi({ base: SERVER_BASE, getToken: () => appleAuth.getToken() });
}
