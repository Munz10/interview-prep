// An example 8-week study plan, with the matching topics in this app. Change it to fit your own time and goals.
export const PLAN = [
  { week: 1, revise: 'Java and Spring Boot', learn: 'SOLID, DRY, KISS, YAGNI, composition over inheritance', build: 'Order service in Spring Boot', topics: ['java', 'jconc', 'spring', 'principles'] },
  { week: 2, revise: 'Python', learn: 'Creational patterns, dependency injection', build: 'Recommendation service in FastAPI', topics: ['python', 'patterns'] },
  { week: 3, revise: 'Go', learn: 'Structural patterns', build: 'API gateway in Go', topics: ['go', 'goconc', 'patterns'] },
  { week: 4, revise: 'JavaScript, TypeScript, Node, React', learn: 'Behavioural patterns', build: 'React admin UI and a Node notification service', topics: ['js', 'ts', 'node', 'react', 'patterns'] },
  { week: 5, revise: 'PostgreSQL, Oracle, MongoDB', learn: 'Database per service, saga, CQRS, event sourcing', build: 'Split databases, add events', topics: ['sql', 'oracle', 'mongo', 'redis', 'messaging', 'micro'] },
  { week: 6, revise: 'Docker and Kubernetes', learn: 'Service discovery, circuit breaker, config, observability', build: 'Everything on minikube with Prometheus and Grafana', topics: ['docker', 'k8s', 'aws', 'observability', 'micro'] },
  { week: 7, revise: 'Jenkins and CI/CD', learn: 'DDD, API design, gRPC, contract testing', build: 'Jenkins pipeline: build, test, deploy', topics: ['cicd', 'ddd', 'api', 'protocols', 'testing', 'gitlinux'] },
  { week: 8, revise: 'TensorFlow and PyTorch', learn: 'System design, one case a day', build: 'Serve a model as its own service, then write it up', topics: ['ml', 'dl', 'cv', 'mlops', 'sysdesign', 'project', 'job', 'behavioural'] },
];

// Prompts for the Stories tab. Start from real events. The hints are only ideas.
export const STORIES = [
  { id: 'perf', title: 'A performance problem you solved', hint: 'A slow page, query or job, and how you found the cause.' },
  { id: 'impact', title: 'The work you are most proud of', hint: 'Something people still use, or that saved them time.' },
  { id: 'lead', title: 'Leading without being the boss', hint: 'Running a process, a release or a group project.' },
  { id: 'conflict', title: 'A disagreement with a colleague', hint: 'A technical choice, a review, or a group project.' },
  { id: 'mistake', title: 'A mistake and what changed after it', hint: 'Something real, that you owned early.' },
  { id: 'learn', title: 'Learning something fast', hint: 'A new language, tool or business area.' },
  { id: 'influence', title: 'Getting others to adopt your idea', hint: 'A tool, habit or standard that your team took up.' },
  { id: 'mentor', title: 'Helping someone grow', hint: 'A new colleague or a student. Leave out names.' },
  { id: 'ambiguity', title: 'Working with unclear requirements', hint: 'A spike or proof of concept for a coming release.' },
  { id: 'pressure', title: 'A tight deadline or a release problem', hint: 'Something that went wrong close to a release.' },
];

// Mock interview line-ups: topics to draw from, in the order they are asked.
export const ROLES = {
  go: { name: 'Backend engineer, Go', draw: [['behavioural'], ['project'], ['go'], ['goconc'], ['redis', 'sql'], ['protocols', 'messaging', 'net'], ['job'], ['k8s', 'docker', 'os'], ['observability', 'testing'], ['sysdesign'], ['micro', 'api'], ['behavioural']] },
  java: { name: 'Backend engineer, Java and Spring', draw: [['behavioural'], ['project'], ['java'], ['jconc'], ['spring'], ['sql', 'oracle'], ['messaging'], ['job'], ['principles', 'patterns', 'ood'], ['sysdesign'], ['micro', 'ddd', 'api'], ['behavioural']] },
  fullstack: { name: 'Full-stack engineer', draw: [['behavioural'], ['project'], ['react', 'reactnative'], ['js', 'html'], ['ts', 'node'], ['api'], ['sql', 'mongo'], ['security', 'net'], ['job', 'a11y'], ['sysdesign'], ['fetest', 'cicd', 'testing'], ['behavioural']] },
  ai: { name: 'AI or ML engineer', draw: [['behavioural'], ['project'], ['llm'], ['rag'], ['ml'], ['dl', 'cv'], ['python'], ['job'], ['mlops', 'aidev'], ['rag', 'llm'], ['sysdesign'], ['behavioural']] },
  fde: { name: 'Forward Deployed Engineer', draw: [['behavioural'], ['fde'], ['job'], ['fde'], ['project'], ['llm', 'rag'], ['oracle', 'sql', 'api'], ['fde'], ['micro', 'messaging'], ['sysdesign'], ['fde'], ['behavioural']] },
};
