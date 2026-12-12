import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { HealthResponse } from "@flowpilot/shared-types";

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api";

export const flowpilotApi = createApi({
  reducerPath: "flowpilotApi",
  baseQuery: fetchBaseQuery({
    baseUrl,
    credentials: "include",
  }),
  tagTypes: ["Document", "Customer", "ServiceRequest", "Conversation"],
  endpoints: (builder) => ({
    getHealth: builder.query<HealthResponse, void>({
      query: () => "/health",
    }),
  }),
});

export const { useGetHealthQuery } = flowpilotApi;
