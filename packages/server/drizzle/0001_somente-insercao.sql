-- Conclusões e lançamentos de XP são livros de eventos: só aceitam inserção.
-- Desfazer uma conclusão ou estornar XP é sempre um registro novo (#5, #14).
CREATE FUNCTION "core"."impedir_alteracao"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'a tabela core.% só aceita inserção', TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "conclusoes_somente_insercao"
  BEFORE UPDATE OR DELETE ON "core"."conclusoes"
  FOR EACH ROW EXECUTE FUNCTION "core"."impedir_alteracao"();
--> statement-breakpoint
CREATE TRIGGER "conclusoes_sem_truncate"
  BEFORE TRUNCATE ON "core"."conclusoes"
  FOR EACH STATEMENT EXECUTE FUNCTION "core"."impedir_alteracao"();
--> statement-breakpoint
CREATE TRIGGER "xp_lancamentos_somente_insercao"
  BEFORE UPDATE OR DELETE ON "core"."xp_lancamentos"
  FOR EACH ROW EXECUTE FUNCTION "core"."impedir_alteracao"();
--> statement-breakpoint
CREATE TRIGGER "xp_lancamentos_sem_truncate"
  BEFORE TRUNCATE ON "core"."xp_lancamentos"
  FOR EACH STATEMENT EXECUTE FUNCTION "core"."impedir_alteracao"();
