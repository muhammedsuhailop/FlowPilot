import { configureStore } from "@reduxjs/toolkit";
import { flowpilotApi } from "./api";

export const store = configureStore({
  reducer: {
    [flowpilotApi.reducerPath]: flowpilotApi.reducer,
  },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(flowpilotApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
