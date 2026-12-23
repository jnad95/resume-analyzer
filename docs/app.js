(() => {
  const $ = (id) => document.getElementById(id);

  const resumeFileInput = $('resumeFile');
  const fileNameEl = $('fileName');
  const dropzone = $('dropzone');
  const resumeTextEl = $('resumeText');
  const jdTextEl = $('jdText');
  const jdUrlEl = $('jdUrl');
  const analyzeBtn = $('analyzeBtn');
  const clearBtn = $('clearBtn');
  const fetchJdBtn = $('fetchJdBtn');
  const fetchStatus = $('fetchStatus');
  const jdPreview = $('jdPreview');
  const errorBox = $('errorBox');
  const resultsEl = $('results');

  const MAX_FILE_BYTES = 5 * 1024 * 1024;
  const MAX_TEXT_CHARS = 120000;

  // PDF.js worker setup
  if (window['pdfjsLib']) {
    window['pdfjsLib'].GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  }

  // ---------- UI helpers ----------
  document.querySelectorAll('.tabs').forEach((tabGroup) => {
    const tabs = tabGroup.querySelectorAll('.tab');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.tab;
        const panel = tabGroup.closest('.panel');
        panel.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        const pane = document.getElementById(target);
        if (pane) pane.classList.add('active');
      });
    });
  });

  resumeFileInput.addEventListener('change', () => {
    const f = resumeFileInput.files[0];
    fileNameEl.textContent = f ? `${f.name} (${formatBytes(f.size)})` : '';
  });

  ['dragenter', 'dragover'].forEach(evt => {
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach(evt => {
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); });
  });
  dropzone.addEventListener('drop', (e) => {
    const files = e.dataTransfer.files;
    if (files && files.length) {
      resumeFileInput.files = files;
      resumeFileInput.dispatchEvent(new Event('change'));
    }
  });

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }
  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.toggle('show', !!msg);
    if (msg) errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function setLoading(isLoading) {
    analyzeBtn.disabled = isLoading;
    analyzeBtn.classList.toggle('loading', isLoading);
    analyzeBtn.querySelector('.btn-label').textContent = isLoading ? 'Analyzing...' : 'Analyze Resume';
  }
  function activeResumeMode() {
    return document.querySelector('[data-tab="resume-file"]').classList.contains('active') ? 'file' : 'text';
  }
  function activeJdMode() {
    return document.querySelector('[data-tab="jd-url"]').classList.contains('active') ? 'url' : 'text';
  }
  function normalizeText(text) {
    return (text || '')
      .replace(/\r\n/g, '\n').replace(/\r/g, '\n')
      .replace(/[\t\f\v]+/g, ' ')
      .replace(/\u00a0/g, ' ')
      .replace(/[ ]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .split('\n').map(l => l.trim()).join('\n').trim();
  }
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
  function clampNum(n, min, max) {
    n = Number(n);
    if (Number.isNaN(n)) return min;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  // ---------- Extraction ----------
  async function extractTextFromFile(file) {
    if (!file) throw new Error('No file selected.');
    if (file.size > MAX_FILE_BYTES) throw new Error('Resume file is too large. Maximum size is 5MB.');
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf')) return extractTextFromPdf(file);
    if (name.endsWith('.docx')) return extractTextFromDocx(file);
    if (name.endsWith('.txt')) return extractTextFromTxt(file);
    throw new Error('Unsupported file type. Please upload a PDF, DOCX, or TXT file.');
  }

  async function extractTextFromPdf(file) {
    if (!window['pdfjsLib']) throw new Error('PDF parser failed to load. Please refresh or use TXT/DOCX/paste text.');
    const buf = await file.arrayBuffer();
    return extractTextFromPdfBytes(buf);
  }

  async function extractTextFromPdfBytes(buf) {
    if (!window['pdfjsLib']) throw new Error('PDF parser failed to load. Please refresh or use TXT/DOCX/paste text.');
    const pdf = await window['pdfjsLib'].getDocument({ data: buf }).promise;
    let parts = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const strings = content.items.map(it => it.str).filter(Boolean);
      parts.push(strings.join(' '));
    }
    const text = normalizeText(parts.join('\n'));
    if (text.length < 30) throw new Error('No extractable text found in PDF. The file may be scanned/image-based. Try pasting the text.');
    return text;
  }

  async function extractTextFromDocx(file) {
    if (!window['mammoth']) throw new Error('DOCX parser failed to load. Please refresh or use PDF/TXT/paste text.');
    const buf = await file.arrayBuffer();
    const result = await window['mammoth'].extractRawText({ arrayBuffer: buf });
    const text = normalizeText(result.value || '');
    if (text.length < 20) throw new Error('No extractable text found in DOCX.');
    return text;
  }

  async function extractTextFromTxt(file) {
    const text = normalizeText(await file.text());
    if (text.length < 10) throw new Error('Text file appears to be empty.');
    return text;
  }

  function isLikelyUrl(s) {
    try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
  }

  async function fetchJobDescriptionFromUrl(url) {
    url = (url || '').trim();
    if (!isLikelyUrl(url)) throw new Error('URL must start with http:// or https://');

    // 1) direct fetch (works for CORS-enabled pages)
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (res.ok) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/pdf') || url.toLowerCase().endsWith('.pdf')) {
          const buf = await res.arrayBuffer();
          const text = await extractTextFromPdfBytes(buf);
          if (text.length >= 80) return { text: cleanJdText(text), source_url: url, mode: 'direct-pdf' };
        } else {
          const body = await res.text();
          const text = extractJdFromHtml(body, url, ct);
          if (text.length >= 80) return { text, source_url: url, mode: 'direct' };
        }
      }
    } catch (_) { /* fall through */ }

    // 2) public reader fallback (Jina AI) for CORS-blocked public pages
    try {
      const proxyUrl = 'https://r.jina.ai/' + url;
      const res = await fetch(proxyUrl, { mode: 'cors' });
      if (res.ok) {
        const body = await res.text();
        const cleaned = cleanJdText(stripReaderBoilerplate(body));
        if (cleaned.length >= 80) return { text: cleaned, source_url: url, mode: 'reader' };
      }
    } catch (_) { /* fall through */ }

    throw new Error('Could not fetch job description from this URL in the browser (site may block CORS/login). Please paste the JD text instead.');
  }

  function extractJdFromHtml(html, sourceUrl, contentType) {
    if ((contentType || '').includes('text/plain')) return cleanJdText(html);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,noscript,svg,canvas,header,footer,nav,aside,form,iframe').forEach(n => n.remove());
    const selectors = ['main','article','[role="main"]','.job-description','#job-description','.jobDescription','#jobDescription','.description','.posting-description','.content'];
    let best = '';
    let bestScore = -1;
    for (const sel of selectors) {
      doc.querySelectorAll(sel).forEach(el => {
        const t = normalizeText(el.innerText || el.textContent || '');
        if (t.length < 200) return;
        const s = scoreJdCandidate(t);
        if (s > bestScore) { best = t; bestScore = s; }
      });
    }
    if (!best) {
      doc.querySelectorAll('article,main,section,div,body').forEach(el => {
        const t = normalizeText(el.innerText || el.textContent || '');
        if (t.length < 200) return;
        const s = scoreJdCandidate(t);
        if (s > bestScore) { best = t; bestScore = s; }
      });
    }
    const text = cleanJdText(best || normalizeText(doc.body ? doc.body.innerText : ''));
    if (text.length < 80) throw new Error('Could not extract enough job description text from the page. Try pasting the JD text instead.');
    return text;
  }
  function scoreJdCandidate(t) {
    const lower = t.toLowerCase();
    const hints = ['responsibil','requirement','qualification','experience','skill','about the role','job description',"what you'll do"];
    let bonus = 0;
    for (const h of hints) if (lower.includes(h)) bonus += 200;
    return t.length + bonus;
  }
  function stripReaderBoilerplate(text) {
    // Jina reader returns markdown with a metadata header; keep the main content.
    let t = (text || '').replace(/\r\n/g, '\n');
    const marker = 'Markdown Content:';
    const idx = t.indexOf(marker);
    if (idx !== -1) t = t.slice(idx + marker.length);
    return t;
  }

  function cleanJdText(text) {
    let t = normalizeText(text);
    t = t.replace(/^Source:\s+\S+\n\n/i, '').trim();
    t = t.replace(/^Title:.*\n+/i, '').trim();
    if (t.length > MAX_TEXT_CHARS) t = t.slice(0, MAX_TEXT_CHARS) + '\n\n[Text truncated due to length]';
    return t;
  }

  // ---------- Analysis engine (browser port) ----------
  const SKILL_KEYWORDS = new Set([
    'python','java','javascript','typescript','c++','c#','go','golang','ruby','php','swift','kotlin','scala','rust','sql','r','matlab','shell','bash',
    'react','react.js','next.js','node','node.js','express','django','flask','fastapi','spring','spring boot','angular','vue','svelte','html','css','sass','tailwind','rest','restful','graphql','grpc','microservices','api','apis',
    'machine learning','deep learning','nlp','computer vision','data analysis','data science','data engineering','pandas','numpy','scikit-learn','sklearn','tensorflow','pytorch','keras','spark','hadoop','airflow','etl','data pipeline','data warehousing','snowflake','bigquery','redshift','dbt','tableau','power bi','statistics','a/b testing','experimentation',
    'aws','azure','gcp','google cloud','docker','kubernetes','k8s','terraform','ansible','ci/cd','cicd','jenkins','github actions','gitlab ci','linux','monitoring','prometheus','grafana',
    'postgresql','postgres','mysql','mongodb','redis','elasticsearch','dynamodb','oracle','sqlite',
    'android','ios','react native','flutter',
    'product management','project management','agile','scrum','kanban','jira','confluence','stakeholder management','roadmap','strategy','user research','ux','ui','figma','prd','go-to-market','gtm','analytics','kpis','okrs','leadership','mentoring',
    'security','oauth','authentication','authorization','testing','unit testing','integration testing','tdd','automation','selenium','cypress','playwright','git','distributed systems','system design','performance','scalability','debugging'
  ]);
  const MULTI_WORD_SKILLS = Array.from(SKILL_KEYWORDS).filter(s => /[\s.+#]/.test(s)).sort((a,b)=>b.length-a.length);
  const SINGLE_WORD_SKILLS = new Set(Array.from(SKILL_KEYWORDS).filter(s => !MULTI_WORD_SKILLS.includes(s)));
  const STOPWORDS = new Set(['a','an','the','and','or','but','if','then','else','when','at','by','for','with','about','against','between','into','through','during','before','after','above','below','to','from','up','down','in','out','on','off','over','under','again','further','once','here','there','why','how','all','each','few','more','most','other','some','such','no','nor','not','only','own','same','so','than','too','very','can','will','just','should','now','is','are','was','were','be','been','being','have','has','had','do','does','did','doing','would','could','might','must','shall','may','you','your','yours','we','our','ours','they','them','their','i','me','my','he','she','it','its','this','that','these','those','as','of','per','etc','eg','ie','within','across','via','using','use','used','work','working','works','role','job','position','candidate','ability','strong','good','excellent','including','include','includes','required','preferred','plus','nice','responsibilities','requirements','qualifications','experience','years','year','team','teams','company','business','environment','knowledge','skills','skill','looking','seeking','join','help','make','ensure','support','build','building','develop','development']);
  const SECTION_PATTERNS = {
    experience: /\b(work experience|professional experience|experience|employment history|work history)\b/i,
    education: /\b(education|academic background|academics|qualifications)\b/i,
    skills: /\b(skills|technical skills|core competencies|competencies|technologies|tools)\b/i,
    summary: /\b(summary|professional summary|profile|objective|about me)\b/i,
    projects: /\b(projects|personal projects|project experience)\b/i,
    certifications: /\b(certifications|certificates|licenses)\b/i,
  };
  const ACTION_VERBS = ['led','built','developed','designed','implemented','created','launched','managed','owned','delivered','improved','increased','reduced','optimized','automated','analyzed','drove','collaborated','mentored','architected','scaled','migrated','deployed','integrated','established','streamlined'];

  function norm(s){ return (s||'').toLowerCase().replace(/\s+/g,' ').trim(); }
  function tokenize(s){ return ((s||'').toLowerCase().match(/[a-zA-Z][a-zA-Z0-9+#.\-/]{1,}/g) || []); }
  function escapeRegExp(s){ return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }
  function canonicalSkill(skill){
    const special = {'python':'Python','java':'Java','javascript':'JavaScript','typescript':'TypeScript','c++':'C++','c#':'C#','go':'Go','golang':'Go','ruby':'Ruby','php':'PHP','swift':'Swift','kotlin':'Kotlin','scala':'Scala','rust':'Rust','sql':'SQL','r':'R','html':'HTML','css':'CSS','aws':'AWS','gcp':'GCP','google cloud':'GCP','azure':'Azure','api':'APIs','apis':'APIs','rest':'REST','restful':'REST','graphql':'GraphQL','grpc':'gRPC','ci/cd':'CI/CD','cicd':'CI/CD','node':'Node.js','node.js':'Node.js','react':'React','react.js':'React','next.js':'Next.js','vue':'Vue','angular':'Angular','django':'Django','flask':'Flask','fastapi':'FastAPI','spring boot':'Spring Boot','postgresql':'PostgreSQL','postgres':'PostgreSQL','mysql':'MySQL','mongodb':'MongoDB','redis':'Redis','elasticsearch':'Elasticsearch','dynamodb':'DynamoDB','docker':'Docker','kubernetes':'Kubernetes','k8s':'Kubernetes','terraform':'Terraform','pandas':'Pandas','numpy':'NumPy','scikit-learn':'scikit-learn','sklearn':'scikit-learn','tensorflow':'TensorFlow','pytorch':'PyTorch','machine learning':'Machine Learning','deep learning':'Deep Learning','nlp':'NLP','a/b testing':'A/B Testing','power bi':'Power BI','nodejs':'Node.js','react native':'React Native','git':'Git','jira':'Jira','figma':'Figma','kpis':'KPIs','okrs':'OKRs','prd':'PRD','ui':'UI','ux':'UX','tdd':'TDD','ios':'iOS','nextjs':'Next.js','reactjs':'React'};
    return special[skill.toLowerCase()] || (skill.length <= 3 ? skill.toUpperCase() : skill.replace(/\b\w/g, c=>c.toUpperCase()));
  }
  function extractSkills(text){
    const n = ' ' + norm(text) + ' ';
    const found = new Set();
    for (const skill of MULTI_WORD_SKILLS) {
      const re = new RegExp('(?<![a-z0-9])' + escapeRegExp(skill.toLowerCase()) + '(?![a-z0-9])');
      if (re.test(n)) found.add(canonicalSkill(skill));
    }
    const tokens = tokenize(text);
    const alias = {js:'javascript',ts:'typescript',py:'python',golang:'go',postgres:'postgresql',k8s:'kubernetes',sklearn:'scikit-learn',nodejs:'node.js',reactjs:'react',nextjs:'next.js',gcp:'google cloud'};
    for (const t of tokens) {
      const clean = t.replace(/\.$/, '');
      const canon = alias[clean] || clean;
      if (SINGLE_WORD_SKILLS.has(canon)) found.add(canonicalSkill(canon));
      if (SINGLE_WORD_SKILLS.has(t)) found.add(canonicalSkill(t));
    }
    if (/(?<![a-z])c\+\+(?![a-z])/.test(n)) found.add('C++');
    if (/(?<![a-z])c#(?![a-z])/.test(n)) found.add('C#');
    if (/\bci\s*\/\s*cd\b|\bcicd\b/.test(n)) found.add('CI/CD');
    if (/\bnode\.js\b/.test(n)) found.add('Node.js');
    if (/\breact\.js\b/.test(n)) found.add('React');
    if (/\bnext\.js\b/.test(n)) found.add('Next.js');
    return Array.from(found).sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase()));
  }
  function extractKeywords(text, topN=30){
    const tokens = tokenize(text);
    const words = tokens.map(t=>t.replace(/[.-]+$/,'')).filter(t=>t.length>2 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
    const counts = new Map();
    for (const w of words) counts.set(w, (counts.get(w)||0)+1);
    const bi = new Map();
    for (let i=0;i<words.length-1;i++){ const a=words[i], b=words[i+1]; if (STOPWORDS.has(a)||STOPWORDS.has(b)) continue; const k=a+' '+b; bi.set(k,(bi.get(k)||0)+1); }
    const scored = new Map();
    for (const [w,c] of counts) scored.set(w,c);
    for (const [bg,c] of bi) if (c>=2) scored.set(bg,c*2);
    const ranked = Array.from(scored.entries()).sort((a,b)=> b[1]-a[1] || b[0].length-a[0].length || a[0].localeCompare(b[0]));
    const out=[]; const seen=new Set();
    for (const [k] of ranked){
      const kn=k.toLowerCase(); if (seen.has(kn)) continue;
      if (Array.from(seen).some(s=> s.includes(kn) && s!==kn)) continue;
      seen.add(kn); out.push(kn); if (out.length>=topN) break;
    }
    return out;
  }
  function detectSections(text){ const lower=(text||'').toLowerCase(); const out={}; for (const [name,pat] of Object.entries(SECTION_PATTERNS)) out[name]=pat.test(lower); return out; }
  function extractContactInfo(text){ const t=text||''; return { email:/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(t), phone:/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}\b/.test(t), linkedin:/linkedin\.com\/in\//i.test(t) }; }
  function estimateYearsExperience(text){
    const t=(text||'').toLowerCase();
    const explicit = Array.from(t.matchAll(/(\d{1,2})\+?\s*(?:\+)?\s*(?:years|yrs)/g)).map(m=>parseInt(m[1],10)).filter(n=>n>0 && n<50);
    if (explicit.length) return Math.max(...explicit);
    const currentYear = new Date().getFullYear();
    const ranges=[]; const re=/\b(20\d{2}|19\d{2})\s*(?:-|–|to)\s*(20\d{2}|19\d{2}|present|current|now)\b/g;
    let m; while((m=re.exec(t))){ const s=parseInt(m[1],10); const eRaw=m[2]; const e=(['present','current','now'].includes(eRaw)?currentYear:parseInt(eRaw,10)); if (s>=1980 && s<=e && e<=currentYear+1) ranges.push([s,e]); }
    if (!ranges.length) return 0;
    ranges.sort((a,b)=>a[0]-b[0]);
    const merged=[]; for (const [s,e] of ranges){ if(!merged.length||s>merged[merged.length-1][1]) merged.push([s,e]); else merged[merged.length-1][1]=Math.max(merged[merged.length-1][1],e); }
    const total = merged.reduce((acc,[s,e])=>acc+(e-s),0); return Math.min(total,40);
  }
  function computeSimilarity(a,b){
    const toksA = tokenize(a).filter(t=>!STOPWORDS.has(t));
    const toksB = tokenize(b).filter(t=>!STOPWORDS.has(t));
    if (!toksA.length || !toksB.length) return 0;
    const makeVec = (toks) => { const m=new Map(); for(let i=0;i<toks.length;i++){ const t=toks[i]; m.set(t,(m.get(t)||0)+1); if(i<toks.length-1){ const bg=t+' '+toks[i+1]; m.set(bg,(m.get(bg)||0)+1);} } return m; };
    const va=makeVec(toksA), vb=makeVec(toksB);
    let dot=0, na=0, nb=0;
    for (const [k,v] of va){ na+=v*v; if(vb.has(k)) dot+=v*vb.get(k); }
    for (const v of vb.values()) nb+=v*v;
    if (!na||!nb) return 0;
    return Math.max(0, Math.min(1, dot/(Math.sqrt(na)*Math.sqrt(nb))));
  }
  function detectSeniority(text){ const t=(text||'').toLowerCase(); if (/\b(principal|staff|lead|head|director|vp|vice president)\b/.test(t)) return 'senior/lead'; if (/\b(senior|sr\.?|iii)\b/.test(t)) return 'senior'; if (/\b(mid-level|mid level|ii|2-5 years|3-5 years)\b/.test(t)) return 'mid-level'; if (/\b(junior|jr\.?|entry.level|graduate|intern|0-2 years|1-2 years)\b/.test(t)) return 'junior/entry'; return 'unspecified'; }
  function clamp(n,lo=0,hi=100){ return Math.max(lo, Math.min(hi,n)); }
  function scoreLabel(score){ if(score>=75) return 'Strong Match'; if(score>=50) return 'Moderate Match'; return 'Weak Match'; }

  function analyzeResume(resumeText, jdText){
    resumeText = (resumeText||'').trim(); jdText=(jdText||'').trim();
    if (!resumeText) throw new Error('Resume text is empty.');
    if (!jdText) throw new Error('Job description text is empty.');
    const resumeSkills = extractSkills(resumeText);
    const jdSkills = extractSkills(jdText);
    const resumeSkillsLower = new Set(resumeSkills.map(s=>s.toLowerCase()));
    const jdSkillsLower = new Set(jdSkills.map(s=>s.toLowerCase()));
    const matchedSkills = jdSkills.filter(s=>resumeSkillsLower.has(s.toLowerCase()));
    const missingSkills = jdSkills.filter(s=>!resumeSkillsLower.has(s.toLowerCase()));
    const extraSkills = resumeSkills.filter(s=>!jdSkillsLower.has(s.toLowerCase()));
    const jdKeywords = extractKeywords(jdText,35);
    const resumeNorm = norm(resumeText); const resumeTokens = new Set(tokenize(resumeText));
    const matchedKeywords=[]; const missingKeywords=[];
    for (const kw of jdKeywords){ const present = kw.includes(' ') ? resumeNorm.includes(kw) : (resumeTokens.has(kw) || resumeNorm.includes(kw)); (present?matchedKeywords:missingKeywords).push(kw); }
    const skillCoverage = jdSkills.length ? (matchedSkills.length / Math.max(jdSkills.length,1)) : (jdKeywords.length ? matchedKeywords.length/Math.max(jdKeywords.length,1) : 0.5);
    const keywordCoverage = jdKeywords.length ? (matchedKeywords.length/Math.max(jdKeywords.length,1)) : 0.5;
    const similarity = computeSimilarity(resumeText, jdText);
    const sections = detectSections(resumeText);
    const contact = extractContactInfo(resumeText);
    const years = estimateYearsExperience(resumeText);
    const seniority = detectSeniority(jdText);
    const wordCount = (resumeText.match(/\S+/g)||[]).length;
    const hasMetrics = /\b\d+(\.\d+)?%|\$\d|\b\d+\+?\s*(users|customers|clients|projects|teams|engineers|people)\b/i.test(resumeText);
    const actionVerbCount = ACTION_VERBS.filter(v=> new RegExp('\\b'+escapeRegExp(v)+'\\b','i').test(resumeText)).length;
    const sectionScore = (['experience','education','skills'].filter(k=>sections[k]).length/3)*100;
    const contactScore = ((contact.email?1:0)+(contact.phone?1:0))*50;
    let lengthScore = 100; if (wordCount < 120) lengthScore=35; else if (wordCount < 250) lengthScore=65; else if (wordCount > 2000) lengthScore=75;
    const skillsScore = clamp(skillCoverage*100);
    const keywordsScore = clamp((0.7*keywordCoverage + 0.3*similarity)*100);
    const experienceScore = clamp((0.55*similarity + 0.25*(sections.experience?1:0) + 0.20*Math.min(actionVerbCount/6,1))*100);
    let educationScore = sections.education ? 100 : 40;
    if (/\b(bachelor|master|phd|b\.s\.|m\.s\.|mba|btech|mtech|degree)\b/i.test(resumeText)) educationScore = Math.max(educationScore, 80);
    const atsScore = clamp(0.4*sectionScore + 0.2*contactScore + 0.2*lengthScore + 0.2*(hasMetrics?100:50));
    const overall = clamp(0.35*skillsScore + 0.25*keywordsScore + 0.20*experienceScore + 0.10*educationScore + 0.10*atsScore);
    const overallInt = Math.round(overall);

    const strengths=[]; const gaps=[]; const suggestions=[];
    if (skillCoverage >= 0.7 && jdSkills.length) strengths.push(`Strong skill coverage: ${matchedSkills.length}/${jdSkills.length} JD skills found.`);
    else if (jdSkills.length) { gaps.push(`Missing ${missingSkills.length} key JD skills (e.g., ${missingSkills.slice(0,5).join(', ')}).`); suggestions.push({priority:'high', suggestion:`Add or highlight missing JD-relevant skills where truthful: ${missingSkills.slice(0,8).join(', ')}.`}); }
    if (similarity >= 0.45) strengths.push('Resume content is well-aligned with the job description language.');
    else { gaps.push('Overall wording/experience alignment with the JD is limited.'); suggestions.push({priority:'high', suggestion:"Mirror the JD's terminology in your experience bullets (where accurate) to improve relevance and ATS match."}); }
    if (sections.experience) strengths.push('Experience section detected.'); else { gaps.push('No clear Experience section detected.'); suggestions.push({priority:'high', suggestion:"Add a clearly labeled 'Experience' section with role, company, dates, and impact bullets."}); }
    if (sections.skills) strengths.push('Skills section detected.'); else { gaps.push('No clear Skills section detected.'); suggestions.push({priority:'medium', suggestion:"Add a dedicated 'Skills' section listing relevant tools and technologies for quick scanning/ATS."}); }
    if (sections.education) strengths.push('Education section detected.'); else suggestions.push({priority:'low', suggestion:"Include an 'Education' section if applicable (degree, institution, year)."});
    if (hasMetrics) strengths.push('Resume includes quantified impact (metrics/percentages/numbers).'); else { gaps.push('Few or no quantified achievements found.'); suggestions.push({priority:'high', suggestion:"Quantify achievements (e.g., 'reduced latency by 30%', 'served 50k users') to demonstrate impact."}); }
    if (contact.email && contact.phone) strengths.push('Contact information (email and phone) detected.'); else { const missingContact=['email','phone'].filter(k=>!contact[k]); gaps.push(`Missing contact info: ${missingContact.join(', ')}.`); suggestions.push({priority:'medium', suggestion:`Ensure your resume includes ${missingContact.join(' and ')} so recruiters can reach you.`}); }
    if (wordCount < 120) suggestions.push({priority:'high', suggestion:'Resume appears very short; add detail on responsibilities, projects, and measurable outcomes.'});
    else if (wordCount > 2000) suggestions.push({priority:'low', suggestion:'Resume is quite long; consider tightening to the most relevant 1-2 pages.'});
    if (missingKeywords.length){ const missingSkillLower=new Set(missingSkills.map(s=>s.toLowerCase())); const importantMissing = missingKeywords.filter(k=>!missingSkillLower.has(k)).slice(0,8); if (importantMissing.length) suggestions.push({priority:'medium', suggestion:`Consider weaving these JD keywords into your resume where relevant: ${importantMissing.join(', ')}.`}); }
    if (!strengths.length) strengths.push('Resume was parsed successfully and can be improved with the suggestions below.');
    if (!gaps.length) gaps.push('No major gaps detected based on the automated checks.');
    const seenSug=new Set(); const deduped=[]; for(const s of suggestions){ if(seenSug.has(s.suggestion)) continue; seenSug.add(s.suggestion); deduped.push(s); }
    const prio={high:0,medium:1,low:2}; deduped.sort((a,b)=>(prio[a.priority]??9)-(prio[b.priority]??9));
    let confidence='high'; const notes=[];
    if (wordCount < 120) { confidence='low'; notes.push('Resume text is very short; results may be less reliable.'); }
    if ((jdText.match(/\S+/g)||[]).length < 60) { confidence='low'; notes.push('Job description is very short; results may be less reliable.'); }
    if (!jdSkills.length && !jdKeywords.length) { confidence='low'; notes.push('Could not extract clear keywords from the job description.'); }
    if (!notes.length) notes.push('Analysis based on keyword/skill coverage, text similarity, and resume structure heuristics. Runs locally in your browser.');

    return { overall_score: overallInt, match_label: scoreLabel(overallInt), confidence, notes,
      category_scores: { skills_match: Math.round(skillsScore), experience_relevance: Math.round(experienceScore), education: Math.round(educationScore), keywords_ats: Math.round(keywordsScore), formatting_quality: Math.round(atsScore) },
      skills: { matched: matchedSkills, missing: missingSkills, extra: extraSkills.slice(0,20), jd_skill_count: jdSkills.length, resume_skill_count: resumeSkills.length },
      keywords: { matched: matchedKeywords.slice(0,25), missing: missingKeywords.slice(0,25), jd_top_keywords: jdKeywords.slice(0,25) },
      resume_insights: { word_count: wordCount, detected_sections: sections, contact, estimated_years_experience: years, has_quantified_metrics: hasMetrics },
      jd_insights: { word_count: (jdText.match(/\S+/g)||[]).length, detected_seniority: seniority, top_skills: jdSkills.slice(0,25) },
      strengths: strengths.slice(0,8), gaps: gaps.slice(0,8), suggestions: deduped.slice(0,10), similarity_score: Math.round(similarity*1000)/10 };
  }

  // ---------- wiring ----------
  fetchJdBtn.addEventListener('click', async () => {
    const url = jdUrlEl.value.trim();
    fetchStatus.textContent = '';
    fetchStatus.className = 'fetch-status';
    jdPreview.textContent = '';
    jdPreview.classList.remove('show');
    if (!url) { fetchStatus.textContent = 'Enter a URL first.'; fetchStatus.classList.add('error'); return; }
    fetchJdBtn.disabled = true;
    fetchStatus.textContent = 'Fetching...';
    try {
      const r = await fetchJobDescriptionFromUrl(url);
      fetchStatus.textContent = `Fetched ${r.text.length.toLocaleString()} characters${r.mode === 'reader' ? ' (via reader fallback)' : ''}.`;
      fetchStatus.classList.add('ok');
      jdPreview.textContent = r.text.slice(0, 3000) + (r.text.length > 3000 ? '\n\n[Preview truncated]' : '');
      jdPreview.classList.add('show');
      jdPreview.dataset.fullText = r.text;
      jdPreview.dataset.sourceUrl = r.source_url || url;
    } catch (err) {
      fetchStatus.textContent = err.message || 'Failed to fetch URL.';
      fetchStatus.classList.add('error');
    } finally {
      fetchJdBtn.disabled = false;
    }
  });

  clearBtn.addEventListener('click', () => {
    resumeFileInput.value = '';
    fileNameEl.textContent = '';
    resumeTextEl.value = '';
    jdTextEl.value = '';
    jdUrlEl.value = '';
    jdPreview.textContent = '';
    jdPreview.classList.remove('show');
    jdPreview.dataset.fullText = '';
    jdPreview.dataset.sourceUrl = '';
    fetchStatus.textContent = '';
    fetchStatus.className = 'fetch-status';
    showError('');
    resultsEl.classList.add('hidden');
  });

  analyzeBtn.addEventListener('click', async () => {
    showError('');
    let resumeText = '';
    let resumeSource = '';
    const resumeMode = activeResumeMode();
    try {
      if (resumeMode === 'file') {
        const file = resumeFileInput.files[0];
        if (!file) return showError('Please upload a resume file (or switch to "Paste text").');
        resumeText = await extractTextFromFile(file);
        resumeSource = `file:${file.name}`;
      } else {
        resumeText = normalizeText(resumeTextEl.value);
        if (!resumeText) return showError('Please paste your resume text (or switch to "Upload file").');
        if (resumeText.length > MAX_TEXT_CHARS) return showError('Pasted resume text is too long. Please shorten it.');
        if (resumeText.length < 30) return showError('Pasted resume text is too short. Please provide more detail.');
        resumeSource = 'pasted_text';
      }

      const jdMode = activeJdMode();
      let jdText = '';
      let jdMeta = { source: 'pasted_text', url: null };
      if (jdMode === 'text') {
        jdText = normalizeText(jdTextEl.value);
        if (!jdText) return showError('Please paste a job description (or switch to "From URL").');
        if (jdText.length > MAX_TEXT_CHARS) return showError('Job description text is too long. Please shorten it.');
        if (jdText.length < 30) return showError('Job description text is too short. Please provide more detail.');
      } else {
        const url = jdUrlEl.value.trim();
        if (!url) return showError('Please provide a job posting URL (or switch to "Paste JD").');
        // reuse preview if same URL
        if (jdPreview.dataset.fullText && jdPreview.dataset.sourceUrl === url) {
          jdText = jdPreview.dataset.fullText;
          jdMeta = { source: 'url', url };
        } else {
          fetchStatus.textContent = 'Fetching JD...';
          fetchStatus.className = 'fetch-status';
          const r = await fetchJobDescriptionFromUrl(url);
          jdText = r.text;
          jdMeta = { source: 'url', url: r.source_url || url };
          fetchStatus.textContent = `Fetched ${r.text.length.toLocaleString()} characters.`;
          fetchStatus.classList.add('ok');
        }
      }

      setLoading(true);
      // yield to UI
      await new Promise(r => setTimeout(r, 30));
      const report = analyzeResume(resumeText, jdText);
      report.input_meta = { resume_source: resumeSource, jd_source: jdMeta.source, jd_url: jdMeta.url };
      renderResults(report);
      resultsEl.classList.remove('hidden');
      resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      showError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  });

  function renderResults(data) {
    const score = data.overall_score || 0;
    $('scoreNumber').textContent = score;
    $('scoreLabel').textContent = data.match_label || '';
    setScoreRing(score);

    const meta = data.input_meta || {};
    const parts = [];
    parts.push(`Resume: ${meta.resume_source === 'pasted_text' ? 'pasted text' : (meta.resume_source || 'uploaded').replace('file:', 'file: ')}`);
    parts.push(meta.jd_source === 'url' ? 'JD: fetched from URL' : 'JD: pasted text');
    if (data.confidence) parts.push(`Confidence: ${data.confidence}`);
    $('metaLine').textContent = parts.join(' · ');

    const skills = data.skills || {};
    const matchedCount = (skills.matched || []).length;
    const totalJdSkills = skills.jd_skill_count || 0;
    $('statSkills').textContent = totalJdSkills > 0 ? `${matchedCount} / ${totalJdSkills}` : `${matchedCount} found`;
    $('statSimilarity').textContent = (data.similarity_score != null) ? `${data.similarity_score}%` : '-';
    const wc = data.resume_insights?.word_count || 0;
    $('statWords').textContent = wc ? `${wc.toLocaleString()} words` : '-';
    $('statSeniority').textContent = data.jd_insights?.detected_seniority || 'unspecified';

    const cats = data.category_scores || {};
    const catItems = [
      ['Skills match', cats.skills_match],
      ['Experience relevance', cats.experience_relevance],
      ['Keywords / ATS', cats.keywords_ats],
      ['Education', cats.education],
      ['Formatting & quality', cats.formatting_quality],
    ];
    $('categoryBars').innerHTML = catItems.map(([name, val]) => {
      const v = clampNum(val, 0, 100);
      const cls = v >= 70 ? '' : v >= 45 ? 'mid' : 'low';
      return `<div class="bar-row"><div class="bar-top"><span class="bar-name">${escapeHtml(name)}</span><span class="bar-val">${v}%</span></div><div class="bar-track"><div class="bar-fill ${cls}" style="width:${v}%"></div></div></div>`;
    }).join('');

    const ri = data.resume_insights || {};
    const sections = ri.detected_sections || {};
    const contact = ri.contact || {};
    const insights = [];
    insights.push(li(`Word count: ${ri.word_count || 0}`, (ri.word_count || 0) >= 250));
    insights.push(li(`Experience section: ${sections.experience ? 'detected' : 'not detected'}`, !!sections.experience));
    insights.push(li(`Skills section: ${sections.skills ? 'detected' : 'not detected'}`, !!sections.skills));
    insights.push(li(`Education section: ${sections.education ? 'detected' : 'not detected'}`, !!sections.education));
    insights.push(li(`Projects section: ${sections.projects ? 'detected' : 'not detected'}`, !!sections.projects));
    insights.push(li(`Email: ${contact.email ? 'found' : 'not found'}`, !!contact.email));
    insights.push(li(`Phone: ${contact.phone ? 'found' : 'not found'}`, !!contact.phone));
    insights.push(li(`Quantified metrics: ${ri.has_quantified_metrics ? 'yes' : 'not detected'}`, !!ri.has_quantified_metrics));
    if (ri.estimated_years_experience) insights.push(li(`Estimated experience: ~${ri.estimated_years_experience} years`, true));
    else insights.push(li('Estimated experience: not detected', false));
    $('resumeInsights').innerHTML = insights.join('');

    renderChips('matchedSkills', (data.skills?.matched || []), 'good', 'No matched skills detected');
    renderChips('missingSkills', (data.skills?.missing || []), 'bad', 'No major skill gaps detected');
    renderChips('matchedKeywords', (data.keywords?.matched || []).slice(0, 20), 'good', 'No matched keywords detected');
    renderChips('missingKeywords', (data.keywords?.missing || []).slice(0, 20), 'neutral', 'No major keyword gaps detected');

    renderList('strengthsList', data.strengths || [], 'No strengths identified.');
    renderList('gapsList', data.gaps || [], 'No major gaps identified.');

    const suggs = data.suggestions || [];
    $('suggestionsList').innerHTML = suggs.length
      ? suggs.map(s => `<li><span class="prio ${escapeHtml(s.priority || 'low')}">${escapeHtml(s.priority || 'low')}</span><span>${escapeHtml(s.suggestion || '')}</span></li>`).join('')
      : '<li><span class="prio low">ok</span><span>No suggestions — looks good.</span></li>';

    const notes = data.notes || [];
    $('notesLine').textContent = notes.length ? `Note: ${notes.join(' ')}` : '';
  }

  function li(text, ok) { return `<li class="${ok ? 'ok' : 'no'}">${escapeHtml(text)}</li>`; }
  function renderChips(id, items, kind, emptyText) { const el=$(id); if(!items||items.length===0){ el.innerHTML=`<span class="chip empty">${escapeHtml(emptyText)}</span>`; return;} el.innerHTML=items.map(item=>`<span class="chip ${kind}">${escapeHtml(String(item))}</span>`).join(''); }
  function renderList(id, items, emptyText) { const el=$(id); if(!items||items.length===0){ el.innerHTML=`<li>${escapeHtml(emptyText)}</li>`; return;} el.innerHTML=items.map(item=>`<li>${escapeHtml(String(item))}</li>`).join(''); }
  function setScoreRing(score) { const deg=Math.round((clampNum(score,0,100)/100)*360); const color=score>=75?'#1f7a6a':score>=50?'#d4872f':'#d45a4a'; $('scoreRing').style.background=`conic-gradient(${color} ${deg}deg, #e6e1d8 ${deg}deg)`; $('scoreLabel').style.color=color; }
})();
