const functions = require('@google-cloud/functions-framework');

const dadosUrl =
  'https://raw.githubusercontent.com/oProfessorArthur/dialogflow-senac/main/dados.json';

const moeda = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
});

function normalizar(valor) {
  return String(valor ?? '').trim().toLowerCase()
    .normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function preco(valor) {
  return typeof valor === 'number' ? moeda.format(valor) : 'não informado';
}

functions.http('webhook', async (req, res) => {
  const responder = texto => res.json({
    fulfillmentMessages: [{ text: { text: [texto] } }]
  });

  const consulta = req.body?.queryResult;
  if (req.method !== 'POST' || !consulta) {
    return res.status(400).json({ error: 'Envie um POST do Dialogflow ES.' });
  }

  if (consulta.action !== 'consultar_medicamento') {
    return responder('Este webhook atende à consulta de preços e estoque.');
  }

  const medicamento = normalizar(consulta.parameters?.medicamento);
  const marca = normalizar(consulta.parameters?.marca);

  if (!medicamento) return responder('Qual é o medicamento?');

  try {
    const resposta = await fetch(dadosUrl, {
      signal: AbortSignal.timeout(3000)
    });
    if (!resposta.ok) throw new Error(`GitHub retornou HTTP ${resposta.status}`);

    const dados = await resposta.json();
    const encontrados = dados.filter(item =>
      normalizar(item.Medicamento) === medicamento &&
      (!marca || normalizar(item.Marcas) === marca)
    );

    if (encontrados.length === 0) {
      return responder('Não encontrei esse medicamento com os dados informados.');
    }

    if (encontrados.length > 1) {
      if (marca) return responder('Encontrei mais de um cadastro para essa combinação.');
      const marcas = [...new Set(encontrados.map(item => item.Marcas))];
      return responder(`Qual marca você deseja consultar? Opções: ${marcas.join(', ')}.`);
    }

    const item = encontrados[0];
    return responder(
      `${item.Medicamento} (${item.Marcas}). ` +
      `Caixas em estoque: ${item['Estoque de caixas'] ?? 'não informado'}. ` +
      `Preço por caixa: ${preco(item['Preço da caixa'])}. ` +
      `Cartelas em estoque: ${item['Estoque de cartela'] ?? 'não informado'}. ` +
      `Preço por cartela: ${preco(item['Preço cartela'])}.`
    );
  } catch (erro) {
    console.error('Falha ao ler dados.json', erro.message);
    return responder('O catálogo está indisponível no momento. Tente novamente.');
  }
});