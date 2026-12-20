import { createFileRoute } from "@tanstack/react-router";
import { SoundsLikeApp } from "@/components/sounds/app";

export const Route = createFileRoute("/")({ component: SoundsLikeApp });
