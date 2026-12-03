# status.app docs

Reference owned by the `apps/status.app` workspace.

- [message-links.md](message-links.md): how the `/m/<chatId>?message-id=<id>` route shows a
  message's channel preview on the web and opens it in the Status app.
- [self-hosting.md](self-hosting.md): build, deploy and operate the Docker image, and what the
  environment variables, CDN caching and security settings have to look like.
- [universal-links.md](universal-links.md): which `status.app` paths the iOS and Android apps claim,
  and how the association files under `public/.well-known/` grant them.
