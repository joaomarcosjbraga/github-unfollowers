<div align="center">

<img src=".github/banner.png" alt="GitHub Unfollowers" width="600" />

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Instale%20gr%C3%A1tis-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/github-unfollowers/lhjcplbgbldjcefdnlnjcogincpgdjjc)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue?style=flat-square&logo=googlechrome)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![GitHub API](https://img.shields.io/badge/GitHub-REST%20API-black?style=flat-square&logo=github)](https://docs.github.com/en/rest)
[![Licença: MIT](https://img.shields.io/badge/Licença-MIT-green?style=flat-square)](LICENSE)

</div>

---

**GitHub Unfollowers** utiliza a API oficial do GitHub para analisar suas conexões. As listas são consultadas e processadas no navegador; o login OAuth opcional usa um backend próprio apenas para trocar o código de autorização, sem armazenar tokens ou dados de perfil.

> Gerencie sua rede do GitHub sem sair do navegador.

---

## Funcionalidades

<table>
<tr>
<td width="50%">

### Listas e Análise

- Identifique quem não te segue de volta
- Veja quem te segue mas você não segue
- Visualize seguidores mútuos
- Comparativo histórico com badge "Novo"
- Detecção automática de perfis inacessíveis

</td>
<td width="50%">

### Ações e Controle

- Deixe de siga / Siga diretamente pela extensão
- Ações em massa com confirmação
- Retomada automática de ações interrompidas
- Whitelist de usuários ignorados, sincronizada por conta GitHub
- Histórico de eventos (follow, unfollow, inacessível)

</td>
</tr>
<tr>
<td>

### Interface

- Interface em tema escuro
- Busca por username em tempo real
- Links diretos para o perfil de cada usuário
- Badge no ícone com novos não-seguidores
- **Suporte a português (Brasil) e inglês com deteção automática**
- **Seletor de idioma com pesquisa**

</td>
<td>

### Técnico

- Cache, histórico e sessão locais; whitelist, contas inacessíveis, cena do painel e idioma sincronizados com o backend por conta GitHub
- Rate-limit awareness com retry automático
- Virtual scroll para listas grandes (50+)
- Login OAuth com PKCE e troca de código no backend
- Atalhos de teclado e navegação por setas
- Acessibilidade com ARIA roles e focus trap

</td>
</tr>
</table>

---

## Demonstração

<img src=".github/demo.png" alt="Demonstração da extensão" width="480" />

---

## Instalação

### Chrome Web Store (recomendado)

[**Instale agora na Chrome Web Store**](https://chromewebstore.google.com/detail/github-unfollowers/lhjcplbgbldjcefdnlnjcogincpgdjjc) (gratuito, sem necessidade de compilação).

### Instalação Manual

1. Clone o repositório:

   ```bash
   git clone https://github.com/byjoaomjbraga/github-unfollowers.git
   ```

2. Abra `chrome://extensions` no Chrome

3. Ative o **Modo do Desenvolvedor** (canto superior direito)

4. Clique em **Carregar sem compactação** e selecione a pasta do projeto

---

## Como Usar

1. Abra a extensão na barra de ferramentas do Chrome
2. Clique em **Entrar com GitHub**; alternativamente, crie um token com os escopos `read:user` + `user:follow` e use o formulário manual
3. Navegue pelas abas:

| Aba | Descrição |
| --- | --- |
| **Não Seguidores** | Você segue, mas não te seguem de volta |
| **Mútuos** | Seguidores que também você segue |
| **Não sigo** | Te seguem, mas você não segue de volta |

4. Use o campo de busca para filtrar por username
5. Clique em **Parar** para deixar de seguir ou **Seguir** para seguir de volta

### Backend OAuth

O backend está no repositório separado [`unfollowers-api`](../unfollowers-api), usa Node.js 20.6 ou superior e o driver `pg`, e deve ser clonado ao lado deste projeto. Para executá-lo localmente:

1. Crie uma OAuth App nas configurações do GitHub. Use `http://localhost:3000/auth/callback` no desenvolvimento e `https://unfollowers-api-icys.onrender.com/auth/callback` em produção.
2. Copie `../unfollowers-api/.env.example` para `../unfollowers-api/.env`. Preencha `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `EXTENSION_IDS` e `DATABASE_URL`. Configure `DATABASE_URL` com a URL do PostgreSQL (por exemplo, Neon) somente no ambiente do backend; não a inclua na extensão nem no Git. O ID da extensão aparece em `chrome://extensions` com o modo de desenvolvedor ativo.
3. Execute `cd ../unfollowers-api && npm run start:local`.
4. Para desenvolvimento local, configure `OAUTH_BACKEND_URL` em `src/constants.js` como `http://localhost:3000` e permita `http://localhost:3000/*` em `manifest.json`. Para produção, a extensão usa `https://unfollowers-api-icys.onrender.com`; configure a mesma origem em `PUBLIC_BASE_URL` no Render e permita o ID publicado em `EXTENSION_IDS`.

O client secret e `DATABASE_URL` ficam exclusivamente no ambiente do backend. Não os coloque na extensão, no Git ou em tickets. O backend associa whitelist, contas inacessíveis, cena do painel e idioma ao ID numérico da conta GitHub; histórico, cache e token permanecem locais. A extensão usa PKCE, estado aleatório e um ticket de uso único; o backend mantém apenas o código OAuth temporariamente em memória. As chamadas subsequentes à API do GitHub continuam sendo feitas diretamente pela extensão. O login OAuth só estará disponível para usuários após o backend ser hospedado e a URL HTTPS ser configurada na extensão.

### Atalhos de Teclado

| Tecla | Ação |
| --- | --- |
| `1` `2` `3` | Trocar entre abas |
| `/` | Focar no campo de busca |
| `H` | Aba Histórico |
| `W` | Aba Whitelist |
| `R` | Aba Listas |
| `T` | Alternar tema |
| `Esc` | Fechar painel / modal |

---

## Tecnologias

| Tecnologia | Finalidade |
| --- | --- |
| JavaScript (ES Modules) | Lógica principal, sem bundler ou build |
| Chrome Extensions Manifest V3 | Service worker, popup, storage |
| GitHub REST API | Dados de seguidores e seguindo |
| Node.js | Troca do código OAuth no backend |
| Chrome Storage API | Sessão, cache e histórico locais |
| PostgreSQL | Whitelist e preferências por conta GitHub |

---

## Estrutura do Projeto

```
github-unfollowers/
├── manifest.json           Configuração da extensão (MV3)
├── src/
│   ├── popup/
│   │   ├── popup.html      Interface principal
│   │   ├── popup.css       Estilos do tema escuro
│   │   └── main.js         Bootstrap do popup
│   ├── account.js          Cliente da API de dados da conta
│   ├── app.js              Lógica principal, eventos, follow/unfollow
│   ├── api.js              GitHub REST API com retry, rate-limit, ETag cache
│   ├── oauth.js            Login OAuth com PKCE
│   ├── ui.js               Renderização, histórico, whitelist, virtual scroll
│   ├── background.js       Service worker: autenticação OAuth, ações em massa e detecção de mudanças
│   ├── store.js            Estado global compartilhado
│   ├── storage.js          Wrapper tipado para chrome.storage.local
│   ├── cache.js            Cache ETag por página
│   ├── constants.js        Constantes compartilhadas
│   ├── dom.js              Helpers $() e $$()
│   ├── history.js          Histórico de eventos (30 dias)
│   ├── i18n.js             Internacionalização (português do Brasil e inglês)
│   ├── theme.js            Gerenciamento das cenas do header
│   ├── utils.js            Funções utilitárias
│   └── dev.js              Mock de cenários de erro (dev)
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## Privacidade

O GitHub Unfollowers não coleta listas de seguidores nem resultados. Esses dados são obtidos diretamente da API oficial do GitHub e processados localmente no navegador. Se o login OAuth estiver habilitado, o backend configurado pelo operador recebe o código de autorização e o troca temporariamente por um token; não persiste o token ou dados de perfil. O token é então salvo localmente pela extensão. Consulte a [Política de Privacidade](privacy-policy.md) para detalhes.

📄 [Política de Privacidade](https://joaomjbraga.github.io/github-unfollowers/privacy-policy)

---

## Contribuindo

Contribuições são bem-vindas!

1. Faça um fork do repositório
2. Crie um branch de funcionalidade (`git checkout -b feature/minha-funcionalidade`)
3. Faça commit usando [Conventional Commits](https://www.conventionalcommits.org/)
4. Envie para o seu fork (`git push origin feature/minha-funcionalidade`)
5. Abra um **Pull Request** contra o branch `main`

---

## Licença

Distribuído sob a [Licença MIT](LICENSE).

---

## Autor

**João M. J. Braga**

[![GitHub](https://img.shields.io/badge/GitHub-joaomjbraga-black?style=flat-square&logo=github)](https://github.com/joaomjbraga)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-joaomjbraga-blue?style=flat-square&logo=linkedin)](https://www.linkedin.com/in/joaomjbraga)
