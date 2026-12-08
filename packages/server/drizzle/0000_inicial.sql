CREATE SCHEMA "core";
--> statement-breakpoint
CREATE TYPE "core"."esforco" AS ENUM('P', 'M', 'G');--> statement-breakpoint
CREATE TYPE "core"."estado_tarefa" AS ENUM('aberta', 'concluida', 'removida');--> statement-breakpoint
CREATE TYPE "core"."tipo_conclusao" AS ENUM('concluida', 'desfeita');--> statement-breakpoint
CREATE TABLE "core"."conclusoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tarefa_id" uuid NOT NULL,
	"data_ocorrencia" date,
	"tipo" "core"."tipo_conclusao" DEFAULT 'concluida' NOT NULL,
	"registrada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core"."configuracoes" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core"."rotinas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"definicao" jsonb NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rotinas_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "core"."tarefas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"titulo" text NOT NULL,
	"notas" text,
	"esforco" "core"."esforco" DEFAULT 'M' NOT NULL,
	"prazo" date,
	"recorrencia" jsonb,
	"origem" text DEFAULT 'manual' NOT NULL,
	"estado" "core"."estado_tarefa" DEFAULT 'aberta' NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tarefas_titulo_nao_vazio" CHECK (length(trim("core"."tarefas"."titulo")) > 0)
);
--> statement-breakpoint
CREATE TABLE "core"."xp_lancamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conclusao_id" uuid,
	"pontos" integer NOT NULL,
	"motivo" text NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "xp_pontos_nao_zero" CHECK ("core"."xp_lancamentos"."pontos" <> 0)
);
--> statement-breakpoint
ALTER TABLE "core"."conclusoes" ADD CONSTRAINT "conclusoes_tarefa_id_tarefas_id_fk" FOREIGN KEY ("tarefa_id") REFERENCES "core"."tarefas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."xp_lancamentos" ADD CONSTRAINT "xp_lancamentos_conclusao_id_conclusoes_id_fk" FOREIGN KEY ("conclusao_id") REFERENCES "core"."conclusoes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conclusoes_tarefa_idx" ON "core"."conclusoes" USING btree ("tarefa_id");--> statement-breakpoint
CREATE INDEX "tarefas_estado_prazo_idx" ON "core"."tarefas" USING btree ("estado","prazo");--> statement-breakpoint
CREATE INDEX "xp_registrado_idx" ON "core"."xp_lancamentos" USING btree ("registrado_em");