CREATE TABLE "core"."avisos_enviados" (
	"tipo" text NOT NULL,
	"dia" date NOT NULL,
	"chat_id" bigint NOT NULL,
	"enviado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "avisos_enviados_tipo_dia_chat_id_pk" PRIMARY KEY("tipo","dia","chat_id"),
	CONSTRAINT "avisos_tipo_valido" CHECK ("core"."avisos_enviados"."tipo" in ('manha', 'noite'))
);
