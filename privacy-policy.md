# Política de Privacidade – GitHub Unfollowers

Última atualização: 12 de dezembro de 2026

## Introdução

O GitHub Unfollowers é uma extensão para Google Chrome desenvolvida para ajudar usuários do GitHub a identificar quais contas eles seguem, mas que não seguem de volta.

Esta Política de Privacidade descreve quais informações são utilizadas pela extensão e como elas são tratadas.

## Coleta de Dados

O GitHub Unfollowers não coleta listas de seguidores nem resultados da análise para publicidade.

A extensão utiliza a API oficial do GitHub. O login pode ser feito com um token pessoal fornecido pelo usuário ou por OAuth, usando o backend configurado pelo operador da extensão para concluir a autenticação.

## Uso das Informações

As informações obtidas através da API do GitHub são utilizadas apenas para:

- Consultar listas de seguidores e usuários seguidos;
- Identificar contas que não seguem o usuário de volta;
- Exibir resultados ao usuário dentro da extensão;
- Permitir ações relacionadas ao gerenciamento de follows.

As listas de seguidores e os resultados da análise são processados localmente e não são enviados ao backend.

Durante o login OAuth, o backend recebe o código temporário de autorização do GitHub e o troca por um token. O código e o token não são persistidos pelo backend. Para sincronizar os dados da conta, a extensão envia o token ao backend por HTTPS; ele é validado com o GitHub e não é armazenado no banco de dados nem registrado em logs. O backend mantém temporariamente, em memória, um hash do token para cache da validação.

O backend armazena em PostgreSQL, vinculados ao ID numérico da conta GitHub, a whitelist, as contas inacessíveis, a cena escolhida para o header e o idioma selecionado. O login público da conta também é mantido para identificar a conta. Esses dados são usados somente para sincronizar as preferências e listas entre instalações da extensão.

## Armazenamento Local

A extensão utiliza o armazenamento local do navegador (Chrome Storage) para manter o token de acesso, o histórico e informações de cache necessárias ao funcionamento.

O token, o histórico e o cache permanecem no dispositivo do usuário. A whitelist, as contas inacessíveis e as preferências de cena e idioma são sincronizadas pelo backend e armazenadas no PostgreSQL.

## Compartilhamento de Dados

O GitHub Unfollowers não vende nem compartilha listas de seguidores ou resultados com terceiros.

Na opção OAuth, o código de autorização é enviado pelo GitHub ao backend configurado para a troca por token. As chamadas para consultar listas e perfis são feitas diretamente entre a extensão e o GitHub. O token pessoal inserido manualmente é enviado do navegador ao GitHub e, para sincronizar os dados da conta, ao backend por HTTPS.

## Serviços de Terceiros

A extensão interage com os serviços oficiais do GitHub por meio de sua API pública. O backend configurado pelo operador inicia e conclui a autenticação e armazena no PostgreSQL os dados de conta e preferências descritos nesta política.
O provedor de hospedagem e o serviço PostgreSQL configurados pelo operador processam esses dados para manter o backend em funcionamento.

O uso desses serviços está sujeito aos termos e políticas do GitHub.

## Segurança

O fluxo OAuth usa `state`, PKCE e tickets de uso único com expiração curta. O backend não recebe o client secret na extensão, não persiste tokens e não processa listas de seguidores. A segurança da hospedagem e do banco de dados depende de sua configuração pelo operador.

## Alterações nesta Política

Esta Política de Privacidade poderá ser atualizada periodicamente para refletir melhorias ou alterações na extensão.

A versão mais recente estará sempre disponível nesta página.

## Código-fonte

O código-fonte do projeto está disponível publicamente para auditoria e contribuições:

https://github.com/byjoaomjbraga/github-unfollowers

## Contato

Desenvolvedor: João M. J. Braga

Repositório do projeto:
https://github.com/byjoaomjbraga/github-unfollowers
