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

  // Tabs
  document.querySelectorAll('.tabs').forEach((tabGroup) => {
    const tabs = tabGroup.querySelectorAll('.tab');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.tab;
        // hide all panes in same panel
        const panel = tabGroup.closest('.panel');
        panel.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        const pane = document.getElementById(target);
        if (pane) pane.classList.add('active');
      });
    });
  });

  // File input
  resumeFileInput.addEventListener('change', () => {
    const f = resumeFileInput.files[0];
    fileNameEl.textContent = f ? `${f.name} (${formatBytes(f.size)})` : '';
  });

  // Drag and drop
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

  // Fetch JD preview
  fetchJdBtn.addEventListener('click', async () => {
    const url = jdUrlEl.value.trim();
    fetchStatus.textContent = '';
    fetchStatus.className = 'fetch-status';
    jdPreview.textContent = '';
    jdPreview.classList.remove('show');
    if (!url) {
      fetchStatus.textContent = 'Enter a URL first.';
      fetchStatus.classList.add('error');
      return;
    }
    fetchJdBtn.disabled = true;
    fetchStatus.textContent = 'Fetching...';
    try {
      const res = await fetch('/api/extract-jd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'Failed to fetch JD.');
      fetchStatus.textContent = `Fetched ${data.text.length.toLocaleString()} characters.`;
      fetchStatus.classList.add('ok');
      jdPreview.textContent = data.text.slice(0, 3000) + (data.text.length > 3000 ? '\n\n[Preview truncated]' : '');
      jdPreview.classList.add('show');
    } catch (err) {
      fetchStatus.textContent = err.message || 'Failed to fetch URL.';
      fetchStatus.classList.add('error');
    } finally {
      fetchJdBtn.disabled = false;
    }
  });

  // Clear
  clearBtn.addEventListener('click', () => {
    resumeFileInput.value = '';
    fileNameEl.textContent = '';
    resumeTextEl.value = '';
    jdTextEl.value = '';
    jdUrlEl.value = '';
    jdPreview.textContent = '';
    jdPreview.classList.remove('show');
    fetchStatus.textContent = '';
    fetchStatus.className = 'fetch-status';
    showError('');
    resultsEl.classList.add('hidden');
  });

  // Analyze
  analyzeBtn.addEventListener('click', async () => {
    showError('');
    const fd = new FormData();

    // Resume
    const resumeMode = activeResumeMode();
    const file = resumeFileInput.files[0];
    const resumeText = resumeTextEl.value.trim();
    if (resumeMode === 'file') {
      if (!file) return showError('Please upload a resume file (or switch to "Paste text").');
      fd.append('resume_file', file);
    } else {
      if (!resumeText) return showError('Please paste your resume text (or switch to "Upload file").');
      fd.append('resume_text', resumeText);
    }

    // JD
    const jdMode = activeJdMode();
    const jdText = jdTextEl.value.trim();
    const jdUrl = jdUrlEl.value.trim();
    if (jdMode === 'text') {
      if (!jdText) return showError('Please paste a job description (or switch to "From URL").');
      fd.append('jd_text', jdText);
    } else {
      if (!jdUrl) return showError('Please provide a job posting URL (or switch to "Paste JD").');
      fd.append('jd_url', jdUrl);
    }

    setLoading(true);
    try {
      const res = await fetch('/api/analyze', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'Analysis failed.');
      renderResults(data);
      resultsEl.classList.remove('hidden');
      resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      showError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  });

  function renderResults(data) {
    // Score
    const score = data.overall_score || 0;
    $('scoreNumber').textContent = score;
    $('scoreLabel').textContent = data.match_label || '';
    setScoreRing(score);

    // Meta
    const meta = data.input_meta || {};
    const parts = [];
    parts.push(`Resume: ${meta.resume_source === 'pasted_text' ? 'pasted text' : (meta.resume_source || 'uploaded').replace('file:', 'file: ')}`);
    if (meta.jd_source === 'url') {
      parts.push(`JD: fetched from URL`);
    } else {
      parts.push('JD: pasted text');
    }
    if (data.confidence) parts.push(`Confidence: ${data.confidence}`);
    $('metaLine').textContent = parts.join(' · ');

    // Summary cards
    const skills = data.skills || {};
    const matchedCount = (skills.matched || []).length;
    const totalJdSkills = skills.jd_skill_count || 0;
    $('statSkills').textContent = totalJdSkills > 0 ? `${matchedCount} / ${totalJdSkills}` : `${matchedCount} found`;
    $('statSimilarity').textContent = (data.similarity_score != null) ? `${data.similarity_score}%` : '-';
    const wc = data.resume_insights?.word_count || 0;
    $('statWords').textContent = wc ? `${wc.toLocaleString()} words` : '-';
    $('statSeniority').textContent = data.jd_insights?.detected_seniority || 'unspecified';

    // Category bars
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
      return `
        <div class="bar-row">
          <div class="bar-top"><span class="bar-name">${escapeHtml(name)}</span><span class="bar-val">${v}%</span></div>
          <div class="bar-track"><div class="bar-fill ${cls}" style="width:${v}%"></div></div>
        </div>`;
    }).join('');

    // Resume insights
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
    if (ri.estimated_years_experience) {
      insights.push(li(`Estimated experience: ~${ri.estimated_years_experience} years`, true));
    } else {
      insights.push(li('Estimated experience: not detected', false));
    }
    $('resumeInsights').innerHTML = insights.join('');

    // Skills/keywords
    renderChips('matchedSkills', (data.skills?.matched || []), 'good', 'No matched skills detected');
    renderChips('missingSkills', (data.skills?.missing || []), 'bad', 'No major skill gaps detected');
    renderChips('matchedKeywords', (data.keywords?.matched || []).slice(0, 20), 'good', 'No matched keywords detected');
    renderChips('missingKeywords', (data.keywords?.missing || []).slice(0, 20), 'neutral', 'No major keyword gaps detected');

    // Strengths / gaps
    renderList('strengthsList', data.strengths || [], 'No strengths identified.');
    renderList('gapsList', data.gaps || [], 'No major gaps identified.');

    // Suggestions
    const suggs = data.suggestions || [];
    $('suggestionsList').innerHTML = suggs.length
      ? suggs.map(s => `
          <li>
            <span class="prio ${escapeHtml(s.priority || 'low')}">${escapeHtml(s.priority || 'low')}</span>
            <span>${escapeHtml(s.suggestion || '')}</span>
          </li>`).join('')
      : '<li><span class="prio low">ok</span><span>No suggestions — looks good.</span></li>';

    // Notes
    const notes = data.notes || [];
    $('notesLine').textContent = notes.length ? `Note: ${notes.join(' ')}` : '';
  }

  function li(text, ok) {
    return `<li class="${ok ? 'ok' : 'no'}">${escapeHtml(text)}</li>`;
  }

  function renderChips(id, items, kind, emptyText) {
    const el = $(id);
    if (!items || items.length === 0) {
      el.innerHTML = `<span class="chip empty">${escapeHtml(emptyText)}</span>`;
      return;
    }
    el.innerHTML = items.map(item => `<span class="chip ${kind}">${escapeHtml(String(item))}</span>`).join('');
  }

  function renderList(id, items, emptyText) {
    const el = $(id);
    if (!items || items.length === 0) {
      el.innerHTML = `<li>${escapeHtml(emptyText)}</li>`;
      return;
    }
    el.innerHTML = items.map(item => `<li>${escapeHtml(String(item))}</li>`).join('');
  }

  function setScoreRing(score) {
    const deg = Math.round((clampNum(score, 0, 100) / 100) * 360);
    const color = score >= 75 ? '#1f7a6a' : score >= 50 ? '#d4872f' : '#d45a4a';
    $('scoreRing').style.background = `conic-gradient(${color} ${deg}deg, #e6e1d8 ${deg}deg)`;
    $('scoreLabel').style.color = color;
  }

  function clampNum(n, min, max) {
    n = Number(n);
    if (Number.isNaN(n)) return min;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
})();
