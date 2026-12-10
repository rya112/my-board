# Segurança

## Como avisar sobre uma falha

Use o **[aviso privado de vulnerabilidade](https://github.com/rya112/my-board/security/advisories/new)** do GitHub (aba *Security › Report a vulnerability*). Só quem mantém o projeto vê o relato até a correção sair.

Não abra uma issue pública para falha de segurança. Sem conta no GitHub, escreva para contato@ricardoakatsuka.com.br com "segurança" no assunto.

Ajuda incluir:

- o que a falha permite fazer, e quem conseguiria;
- os passos para reproduzir, com a versão do app (rodapé da tela Hoje) e do Android;
- se você já sabe, onde está no código.

Não mande backups, senhas, chaves de API nem dados pessoais reais. Se precisar de um exemplo, crie um com dados inventados.

## O que esperar

O My Board é um projeto independente feito no Brasil, sem equipe de plantão. A meta é:

- responder em até 7 dias;
- corrigir falhas graves numa versão nova assim que possível, com o crédito a quem avisou (se quiser) nas notas da versão e no aviso publicado.

## Versões cobertas

Só a versão mais nova em [Releases](https://github.com/rya112/my-board/releases). As correções saem numa versão nova, não em versões antigas. Os APKs de teste dos PRs não são cobertos.

## O que conta

Interessam principalmente:

- dados que saem do aparelho sem a pessoa pedir (o que pode sair está em [docs/arquitetura.md](docs/arquitetura.md#o-que-sai-do-aparelho));
- o backup: ler, alterar sem ser percebido ou abrir sem a senha ([docs/backup.md](docs/backup.md));
- a chave da IA: vazamento fora do Android Keystore, ou envio para outro destino que não `api.anthropic.com` ([docs/ia.md](docs/ia.md));
- outro app do celular conseguir ler ou mudar os dados do My Board;
- o APK publicado: assinatura, checksum, ou a cadeia de build e release ([docs/release.md](docs/release.md)).

Ficam de fora:

- ataques que exigem o celular desbloqueado com acesso de root (veja os limites em [docs/arquitetura.md](docs/arquitetura.md#banco-do-aparelho));
- falhas do Android, do WebView ou das bibliotecas, que devem ir para quem as mantém (mas avise se o My Board usa uma versão afetada);
- senha de backup fraca escolhida pela própria pessoa.
