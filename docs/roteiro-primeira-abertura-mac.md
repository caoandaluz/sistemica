# Roteiro da primeira abertura no Mac (para o Alexandre)

O guia termina com uma lista que o Rafael marca e devolve. Este roteiro diz o que cada resposta quer dizer e o que fazer quando ela sai diferente. Com a lista de volta, as pendências S1 (Mac nunca testado em máquina real) e E5/S2 (primeira abertura e migração no Mac) ficam resolvidas, ou viram uma versão 1.0.1.

| Item da lista | Esperado | Se vier diferente |
|---|---|---|
| Modelo do Mac e versão do macOS | MacBook Air M2, macOS 15.x | macOS anterior ao 12: a 1.0.0 não abre (mínimo 12.0). Mac Intel: conferir que ele usou o dmg "Mac com Intel". |
| Qual arquivo usou | o dmg da pasta "Mac com chip Apple" | Usou o de Intel num Mac M2: o Mac pode pedir para instalar o Rosetta; funciona, mas mais lento. Pedir para trocar pelo certo. Usou o de chip Apple num Intel: não abre. |
| O dmg abriu | sim | Se o Safari baixou e abriu sozinho, ou o arquivo veio corrompido: pedir para baixar de novo pelo Chrome e conferir o SHA-256 (`shasum -a 256 <arquivo>`) contra o `SHA256SUMS.txt`. |
| Arrastou e substituiu | sim ("Substituir", ou era a primeira vez) | "Manter Ambos" deixa dois Sistemica em Aplicativos, e o Finder põe o " 2" no que chega: "Sistemica 2" é a 1.0.0. Pedir para mover para o Lixo o "Sistemica" sem o 2 (a 0.0.1) e abrir só o "Sistemica 2". A 0.0.1 não confere a versão do banco ao abrir: abri-la depois da migração gravaria num banco v2 (que continua válido para a 1.0.0, com a mesma cadeia, mas sem backups nesse período) e trocaria o `preferencias.json` por `preferencias.json.invalido`, de modo que nome, modo administrador, filtros salvos e pastas voltam ao padrão na 1.0.0. |
| Apareceu o bloqueio | sim | Se não apareceu e o programa abriu direto, tudo bem (o macOS já tinha liberado). |
| "Abrir Mesmo Assim" apareceu e funcionou | sim | Se o botão não aparece em Privacidade e Segurança: pedir para tentar abrir o programa de novo e voltar aos Ajustes logo em seguida (o botão some depois de um tempo). |
| Apareceu "danificado" | não | Quer dizer que o macOS recusou a assinatura ad hoc ou a quarentena. Você decide se manda o comando `xattr -dr com.apple.quarantine /Applications/Sistemica.app` no Terminal, explicando que ele só tira a marca de "baixado da internet" deste programa. Antes, conferir o SHA-256 do dmg. |
| Tela do nome ou o projeto apareceu | sim | Janela em branco ou fecha sozinho: pedir um print e o modelo do Mac; se a tela de início aparece, pedir o "Exportar diagnóstico" dela. |
| Tempo do clique em Laje e Eduardo até o Painel | até uns 30 s (migração do banco v1 da 0.0.1, com backup antes; a tela fica parada sem indicador) | Acima de 30 s, ou travou: pedir o diagnóstico. Se ele fechou à força durante a migração, nada se perde: a migração roda numa transação única, o banco fica v1 e a próxima abertura faz outra cópia e migra de novo. O backup `antes-migracao` fica só como volta manual. |
| O que tinha marcado continua | sim | Não continua: não abrir de novo; pedir o diagnóstico e um print do Histórico. O backup `antes-migracao` guarda o banco de antes. |
| Histórico mostra "Banco atualizado da versão 1 para a 2" | sim, para quem atualizou | Não aparece numa atualização: o projeto aberto não é o antigo (talvez ele tenha aberto o .zip num projeto novo); conferir pela lista de projetos do Início. |
| Tabela mestre com 4.335 comentários | sim | Número diferente: pedir o diagnóstico (`comentarios` no JSON) e um print do Painel. |
| Um vídeo toca na Ficha | sim | Não toca: o diagnóstico diz se os vídeos estão no projeto (`videos.L`, `videos.E`). Se estão e não toca, pedir um print da Ficha e o diagnóstico. Se não estão, os vídeos não vieram com o projeto (o projeto da 0.0.1 tinha os vídeos; conferir se ele abriu o projeto certo). |
| ⌘ + Z desfaz uma mudança de estado | sim | Não desfaz: anotar a tela em que ele estava; pode ser foco num campo de texto (onde ⌘ + Z desfaz a digitação). |
| xlsx abriu no Excel ou no Numbers | sim | Não abre no Numbers: pedir para tentar no Excel ou no Google Planilhas e mandar o arquivo se falhar nos dois. |
| "Exportar diagnóstico" gerou o arquivo | sim | Não gerou: anotar a mensagem que apareceu. |
| Pedido de acesso a Documentos ou Downloads | pode aparecer na primeira exportação ou importação | Se ele negou, exportar e importar falham com "Confira a pasta escolhida" ou "Confira se ele ainda existe". Conserto: Ajustes do Sistema › Privacidade e Segurança › Arquivos e Pastas › Sistemica, ligar a pasta. |
| Pedido de senha para "Sistemica Safe Storage" | pode aparecer (o fusível de cookies cifrados; cada versão ad hoc é outro programa para as Chaves) | Permitir ou negar dá no mesmo: o programa não usa cookies. Se incomodar, desligar o fusível numa 1.0.1. |

Quando a lista voltar, registrar o resultado no relatório da Etapa 5 (commit `Etapa 5: resultado da primeira abertura no Mac`) ou abrir a 1.0.1 com o que falhou.
