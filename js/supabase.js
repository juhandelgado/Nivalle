// NIVALLE — conexão inicial com o Supabase.
// A chave publishable pode ser usada no navegador; nunca coloque aqui uma secret/service_role.
// A segurança dos dados depende também das políticas RLS configuradas no painel Supabase.

const NIVALLE_SUPABASE_URL = "https://cnitxwwqmjxyvfvkqlvs.supabase.co";
const NIVALLE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_gDtFbVmtN2SFPB3qNLfOfw_F3tj7q73";

// O SDK é carregado pelo index.html antes deste arquivo.
if (window.supabase && typeof window.supabase.createClient === "function") {
  window.supabaseClient = window.supabase.createClient(
    NIVALLE_SUPABASE_URL,
    NIVALLE_SUPABASE_PUBLISHABLE_KEY
  );

  // Testa a conexão consultando a tabela de produtos sem alterar os dados.
  // Este teste não significa que cadastro, avaliações ou pedidos já estejam integrados.
  window.testarConexaoSupabase = async function () {
    try {
      const { error } = await window.supabaseClient
        .from("produtos")
        .select("*")
        .limit(1);

      if (error) {
        console.error("Nivalle/Supabase: o cliente foi iniciado, mas a consulta à tabela produtos falhou.", error.message);
        return { conectado: false, mensagem: error.message };
      }

      console.info("Nivalle/Supabase: conexão confirmada; a tabela produtos respondeu.");
      return { conectado: true, mensagem: "Conexão confirmada." };
    } catch (erro) {
      console.error("Nivalle/Supabase: não foi possível testar a conexão.", erro);
      return { conectado: false, mensagem: erro.message || "Erro inesperado." };
    }
  };

  // Aguarda o DOM estar pronto e executa o teste inicial.
  window.addEventListener("DOMContentLoaded", () => {
    window.testarConexaoSupabase();
  }, { once: true });
} else {
  console.error("Nivalle/Supabase: SDK não carregado. Confira a conexão com a internet e a tag do SDK no index.html.");
}
