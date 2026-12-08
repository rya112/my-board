CREATE TYPE "core"."estado_captura" AS ENUM('pendente', 'confirmada', 'descartada', 'expirada');--> statement-breakpoint
CREATE TABLE "core"."capturas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" bigint NOT NULL,
	"texto" text NOT NULL,
	"proposta" jsonb NOT NULL,
	"via" text NOT NULL,
	"estado" "core"."estado_captura" DEFAULT 'pendente' NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"resolvida_em" timestamp with time zone,
	CONSTRAINT "capturas_via_valida" CHECK ("core"."capturas"."via" in ('ia', 'simples'))
);
--> statement-breakpoint
CREATE TABLE "core"."ideias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"texto" text NOT NULL,
	"origem" text DEFAULT 'manual' NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "capturas_criada_idx" ON "core"."capturas" USING btree ("criada_em");