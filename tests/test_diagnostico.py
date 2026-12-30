import unittest

from scripts.diagnostico import analisar, dicas


class Diagnostico(unittest.TestCase):
    def test_campos_permitidos(self):
        linha = ("[diag] ciclo=8 wifi=0 hora=1 ntp=0 configReady=1 resync=1 "
                 "get=401 post=-1 fila=7 pico=9 invalidas=1 excesso=2 inicio=3 "
                 "erros=4 espera_ms=30000 ciclo_ms=120 segredo=123")
        c, dados = analisar(linha + "\n" + linha + "\n[http] Erro 401 ao enviar.")
        self.assertEqual(c["ciclos"], 2)
        self.assertEqual(dados["excesso"], 2)
        self.assertNotIn("segredo", dados)
        self.assertTrue(any("NTP" in d for d in dicas(c, dados)))
        self.assertTrue(any("chave" in d for d in dicas(c, dados)))
        self.assertFalse(analisar(linha + "\n=== OREMETRIX ===")[1])

    def test_legado_e_linha_parcial(self):
        c, dados = analisar("[ds18] 0 sensor(es) encontrado(s).\n[diag] ciclo=3")
        self.assertEqual(c["sem_sonda"], 1)
        self.assertEqual(c["diagnostico_incompleto"], 1)
        self.assertFalse(dados)
