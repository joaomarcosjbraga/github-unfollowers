# Política de Privacidade – GitHub Unfollowers

Última atualização: 12 de dezembro de 2026

## Introdução

O GitHub Unfollowers é uma extensão para Google Chrome desenvolvida para ajudar usuários do GitHub a identificar quais contas eles seguem, mas que não seguem de volta.

Esta Política de Privacidade descreve quais informações são utilizadas pela extensão e como elas são tratadas.

## Coleta de Dados

O GitHub Unfollowers não coleta listas de seguidores, resultados da análise ou dados para publicidade.

A extensão utiliza a API oficial do GitHub. O login pode ser feito com um token pessoal fornecido pelo usuário ou por OAuth, usando o backend configurado pelo operador da extensão para concluir a autenticação.

## Uso das Informações

As informações obtidas através da API do GitHub são utilizadas apenas para:

- Consultar listas de seguidores e usuários seguidos;
- Identificar contas que não seguem o usuário de volta;
- Exibir resultados ao usuário dentro da extensão;
- Permitir ações relacionadas ao gerenciamento de follows.

As listas e os resultados são processados localmente e não são enviados ao backend OAuth.

Durante o login OAuth, o backend recebe o código temporário de autorização do GitHub e o troca por um token. O código e o token são tratados apenas em memória durante a autenticação; não são armazenados ou registrados em logs pelo backend. O token é enviado à extensão e salvo no armazenamento local do navegador.

## Armazenamento Local

A extensão pode utilizar o armazenamento local disponibilizado pelo navegador (Chrome Storage) para salvar preferências ou informações necessárias ao funcionamento da extensão.

Preferências, listas em cache e o token de acesso permanecem no dispositivo do usuário. O backend não persiste o token nem os dados consultados pela extensão.

## Compartilhamento de Dados

O GitHub Unfollowers não vende nem compartilha listas ou resultados com terceiros.

Na opção OAuth, o código de autorização é enviado pelo GitHub ao backend configurado para a troca por token. As chamadas posteriores à API e os dados de perfil são enviados diretamente entre a extensão e o GitHub. O token pessoal inserido manualmente é enviado diretamente do navegador ao GitHub.

## Serviços de Terceiros

A extensão interage com os serviços oficiais do GitHub por meio de sua API pública. O fluxo OAuth também interage com o backend configurado pelo operador, exclusivamente para iniciar e concluir a autenticação.

O uso desses serviços está sujeito aos termos e políticas do GitHub.

## Segurança

O fluxo OAuth usa `state`, PKCE e tickets de uso único com expiração curta. O backend não recebe o client secret na extensão, não armazena tokens e não processa as listas de seguidores. A segurança da hospedagem do backend depende de sua configuração pelo operador.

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
