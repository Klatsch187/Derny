/** Just enough of GitHub's REST API, in memory. */
export class FakeGitHub {
  files = new Map<string, { sha: string; content: string }>();
  commits: string[] = [];
  requests: string[] = [];
  isPrivate = true;
  canPush = true;
  status = 0;
  private n = 0;

  fetch = (async (url: string, init: RequestInit = {}) => {
    const path = url.replace('https://api.github.com/repos/me/log', '');
    this.requests.push(`${init.method ?? 'GET'} ${path}`);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (this.status) return json({}, this.status);
    if (path === '') return json({ private: this.isPrivate, default_branch: 'main', permissions: { push: this.canPush } });
    if (path.startsWith('/git/trees/')) {
      if (!this.files.size) return json({ message: 'Git Repository is empty.' }, 409);
      return json({ tree: [...this.files].map(([p, f]) => ({ path: p, type: 'blob', sha: f.sha })) });
    }
    if (path.startsWith('/git/blobs/')) {
      const f = [...this.files.values()].find((x) => x.sha === path.slice(11))!;
      return json({ content: f.content.replace(/(.{60})/g, '$1\n') });
    }
    if (path.startsWith('/contents/') && init.method === 'PUT') {
      const p = decodeURIComponent(path.slice(10));
      const b = JSON.parse(init.body as string) as { message: string; content: string; sha?: string };
      if (this.files.get(p)?.sha !== b.sha) return json({ message: 'sha mismatch' }, 409);
      const sha = `sha${++this.n}`;
      this.files.set(p, { sha, content: b.content });
      this.commits.push(b.message);
      return json({ content: { sha } }, 201);
    }
    return json({}, 404);
  }) as typeof fetch;

  json(path: string) {
    return JSON.parse(Buffer.from(this.files.get(path)!.content, 'base64').toString('utf8'));
  }
}
