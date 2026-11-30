import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useAuth } from "@clerk/react";

export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export function useApi() {
  const { getToken } = useAuth();
  return useMemo(() => {
    const inst = axios.create({ baseURL: API });
    inst.interceptors.request.use(async (cfg) => {
      const token = await getToken();
      if (token) cfg.headers.Authorization = `Bearer ${token}`;
      return cfg;
    });
    return inst;
  }, [getToken]);
}

export function useMe() {
  const api = useApi();
  const [me, setMe] = useState(null);
  useEffect(() => { api.get("/me").then((r) => setMe(r.data)).catch(() => setMe({ role: "member" })); }, [api]);
  return me;
}

const imageCache = new Map();

export async function fetchSnapshotBlob(api, id, variant) {
  const key = `${id}:${variant}`;
  if (!imageCache.has(key)) {
    const p = api.get(`/snapshots/${id}/image`, { params: { variant }, responseType: "blob" })
      .then((r) => URL.createObjectURL(r.data));
    p.catch(() => imageCache.delete(key));
    imageCache.set(key, p);
  }
  return imageCache.get(key);
}

export function useSnapshotImage(api, id, variant) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    setSrc(null);
    if (id && variant) fetchSnapshotBlob(api, id, variant).then((u) => alive && setSrc(u)).catch(() => {});
    return () => { alive = false; };
  }, [api, id, variant]);
  return src;
}

export const errMsg = (e) => e?.response?.data?.detail || e?.message || "Something went wrong";
