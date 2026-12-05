# SecretSanta

application de secret santa qui fonctionne en github page.

## ecrans
un ecran d'admin ou on rentre tous les noms de participants. 
L'url gare la liste des participants, elle change quand on ajoute un nouveau nom

l'adminn a un bouton pour lancer le tirage
2 tirages possibles:
- des duos qui s'offrent des cadeaux mutuels (eventuellement un trio pour les cas impairs) A<>B C<>D
- une chaine complete A > B > C > D > A

quand le tirage est fait, l'url d'admin donne un tableau avec les participants et un lien perso à envoyer à chacun. cette nouvelle url d'admin est la définitive et contient l'association des participants entre eux.

Le lien perso est une page qui demande de confirmer qu'on est bien "Prénom" et affiche ensuite à qui offrir un cadeau (le nom etait dans le has de la variable en URL parameter)

l'url d'admin (la version finale) contient un bouton pour afficher le tableau complet des associations entre participants. à n'utiliser qu'à la fin !

## Technique
pas de base de donnée, tout tient dans un hash en url parameter.

## Theme
ambiance Noel
l'admin peut donner un nom à son secret santa, qui s'affichera alors dans toutes les pages
