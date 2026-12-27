---
title: "Using TypePHP with Symfony"
description: "What Doctrine entities, repositories, controllers, voters and tagged services look like in .tphp."
---

# Using TypePHP with Symfony

This page shows what common Symfony and Doctrine code looks like in `.tphp`. For installation, configuration and production builds, see the [Symfony bundle](https://github.com/typephp-php/typephp-lang-symfony-bundle).

## Entities

Exact types go directly on the properties, also in collections:

```tphp
// id and mapping attributes are left out, they are the same as in PHP
final class Post
{
    public function __construct(
        public non-empty-string $title,
        public non-empty-string $content,

        private Collection<int, Comment> $comments = new ArrayCollection(),
    ) {}

    public function getComments(): list<Comment>
    {
        return $this->comments->getValues();
    }
}
```

`title` and `content` can be changed from outside, and your static analyzer reports anything that is not a `non-empty-string`. `getComments()` returns a list, so nobody can change the collection itself.

## Repositories

Write `ServiceEntityRepository<Post>` directly in the code, instead of in an `@extends` docblock:

```tphp
final class PostRepository extends ServiceEntityRepository<Post>
{
    // the constructor is the same as in PHP

    public function findLatest(positive-int $limit = 10): list<Post>
    {
        return $this->findBy([], ['id' => 'DESC'], $limit);
    }
}
```

## Controllers

Controllers look the same as in PHP:

```tphp
final class BlogController extends AbstractController
{
    #[Route('/', name: 'blog_index', methods: ['GET'])]
    public function index(PostRepository $postRepository): Response
    {
        $posts = $postRepository->findLatest(limit: 5);

        return $this->render('blog/index.html.twig', [
            'posts' => $posts,
        ]);
    }
}
```

The difference is in what gets checked. With `limit: 0`, both PHPStan and Psalm report an error:

```
PHPStan:
Parameter $limit of method App\Repository\PostRepository::findLatest()
expects int<1, max>, 0 given.

Psalm:
Argument 1 of App\Repository\PostRepository::findLatest
expects int<1, max>, but 0 provided
```

## Voters

A voter says which attributes and which subject it supports. `voteOnAttribute()` can then use those types, instead of `string` and `mixed`:

```tphp
type TPostAttribute = 'POST_VIEW'|'POST_EDIT';

final class PostVoter extends Voter<TPostAttribute, Post>
{
    // supports() is the same as in PHP

    #[\Override]
    protected function voteOnAttribute(
        TPostAttribute $attribute,
        Post $subject,
        TokenInterface $token,
        ?Vote $vote = null,
    ): bool {
        return match ($attribute) {
            'POST_VIEW' => true,
            'POST_EDIT' => in_array(
                'ROLE_ADMIN',
                $token->getRoleNames(),
                true,
            ),
        };
    }
}
```

PHP itself wouldn't allow these narrower parameters, but TypePHP compiles them back to `string` and `mixed`, and keeps the exact types in the docblock.

## Tagged services

```tphp
#[AutoconfigureTag]
interface PostExporterInterface
{
    public function export(list<Post> $posts): non-empty-string;
}
```

Symfony passes in every service that implements it:

```tphp
final class PostExporter
{
    public function __construct(
        #[AutowireIterator(PostExporterInterface::class)]
        private iterable<PostExporterInterface> $exporters,
    ) {}

    public function exportAll(list<Post> $posts): iterable<non-empty-string>
    {
        foreach ($this->exporters as $exporter) {
            yield $exporter->export($posts);
        }
    }
}
```

## Static analysis

```bash
vendor/bin/tphp check
```

## Related Documentation

* Generic classes and interfaces: [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance)
* Types like `TPostAttribute`: [Type Aliases & Imports](/lang/docs/syntax/type-aliases-and-imports)
* All options of `tphp check`: [Static Analysis](/lang/docs/toolchain/static-analysis)
